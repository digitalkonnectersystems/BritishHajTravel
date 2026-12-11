'use server';

import { requireAdmin } from '@/lib/requireAdmin';
import { getFormsSettings, getPageBySlug } from '@/actions/pageActions';
import { randomUUID } from 'node:crypto';
import { writeBackendLog, databaseErrorCode } from '@/lib/backendLogger';
import { recordPublicEnquiry } from '@/lib/publicEnquiryAudit';
import { isValidUkPhone } from '@/lib/ukPhone';

import { db } from '@/db';
import { enquiries, quoteEnquiries, packageBookingEnquiries, contactEnquiries, visaEnquiries, flightEnquiries, blogPosts } from '@/db/schema';
import { eq, desc, inArray, and, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { dispatchFormEmails, type FormEmailAudit } from '@/lib/emailService';
import { logAdminActivityAction } from '@/actions/activityActions';
import { enquiryFormLabel } from '@/lib/formEnquiryCatalog';
import { writeEnquiryStatusAudit } from '@/lib/enquiryStatusAudit';

const validEmail = (email: unknown) => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
const validName = (name: unknown) => typeof name === 'string' && name.trim().length >= 2 && name.trim().length <= 255;
const countOk = (count: unknown, min=0) => typeof count === 'number' && Number.isSafeInteger(count) && count >= min && count <= 99;
const enquiryReference = (prefix: string) => `${prefix}-${randomUUID().replace(/-/g,'').slice(0,20).toUpperCase()}`;

/** Public callers cannot choose arbitrary email templates or recipient routes. */
function allowedFormName(requested: unknown, allowed: readonly string[], fallback: string): string {
  return typeof requested === 'string' && allowed.includes(requested) ? requested : fallback;
}

async function recordSubmissionFailure(source:string, error:unknown) {
 await writeBackendLog({severity:'error',category:'Form Submissions',source,message:`Database submission failed (${databaseErrorCode(error)})`});
}


async function saveEnquiryEmailAudit(enquiryNumber: string, audit?: FormEmailAudit) {
  if (!audit) return;
  try {
    await db.update(enquiries).set({
      sourceForm: enquiryFormLabel(audit.formName),
      emailTo: audit.to.join(', '),
      emailCc: audit.cc.join(', '),
      emailBcc: audit.bcc.join(', '),
      emailSubject: audit.subject,
      emailHtml: audit.html,
      emailDeliveryStatus: audit.status,
      updatedAt: new Date(),
    }).where(eq(enquiries.enquiryNumber, enquiryNumber));
  } catch (error) {
    console.error('Failed to save enquiry email audit snapshot:', error);
  }
}

async function dispatchAndStoreEnquiryEmail(
  enquiryNumber: string,
  formName: string,
  submittedData: Record<string, any>,
) {
  return dispatchFormEmails(
    formName,
    submittedData,
    undefined,
    (audit) => saveEnquiryEmailAudit(enquiryNumber, audit),
  );
}

async function isBlogPublishedWithForm(sourcePage: string, formKey: string) {
  const slug = String(sourcePage || '').split('/').filter(Boolean).join('/');
  if (!slug || slug.includes('/')) return false;
  const rows = await db
    .select({ id: blogPosts.id })
    .from(blogPosts)
    .where(and(
      eq(blogPosts.slug, slug),
      eq(blogPosts.isPublished, true),
      eq(blogPosts.formKey, formKey),
    ))
    .limit(1);
  return rows.length > 0;
}

/** Enquiry for a reusable Umrah registration section on published CMS pages. */
export async function submitUmrahRegistrationEnquiryAction(data: {
  name: string;
  email: string;
  phone: string;
  postcode?: string;
  airport: string;
  packageTier: string;
  travelDate: string;
  passengers: number;
  makkahDays: number;
  madinahDays: number;
  sourcePage: string;
}) {
  const sourcePage = '/' + String(data.sourcePage || '').split('/').filter(Boolean).join('/') + '/';
  if (sourcePage.length > 255 || sourcePage.includes('..')) {
    return { success: false, error: 'Invalid enquiry page.' };
  }
  const clean = {
    name: String(data.name || '').trim(),
    email: String(data.email || '').trim(),
    phone: String(data.phone || '').trim(),
    postcode: String(data.postcode || '').trim(),
    airport: String(data.airport || '').trim(),
    packageTier: String(data.packageTier || '').trim(),
    travelDate: String(data.travelDate || '').trim(),
    passengers: data.passengers,
    makkahDays: data.makkahDays,
    madinahDays: data.madinahDays,
  };
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(clean.travelDate)
    && !Number.isNaN(Date.parse(clean.travelDate))
    && new Date(clean.travelDate).toISOString().slice(0, 10) === clean.travelDate;
  if (!validName(clean.name) || !validEmail(clean.email) || !isValidUkPhone(clean.phone) ||
      clean.postcode.length > 20 ||
      !clean.airport || clean.airport.length > 120 || !clean.packageTier || clean.packageTier.length > 120 ||
      !dateValid || !countOk(clean.passengers, 1) ||
      !countOk(clean.makkahDays, 1) || clean.makkahDays > 60 ||
      !countOk(clean.madinahDays, 1) || clean.madinahDays > 60) {
    return { success: false, error: 'Please complete all fields with valid details. Phone must be +44 followed by 10 digits.' };
  }
  try {
    const pageSlug = sourcePage === '/' ? '/' : sourcePage.slice(0, -1);
    const cmsPage = await getPageBySlug(pageSlug);
    const sections = (() => {
      if (!cmsPage?.sections) return [] as any[];
      if (Array.isArray(cmsPage.sections)) return cmsPage.sections;
      try { const parsed = JSON.parse(String(cmsPage.sections)); return Array.isArray(parsed) ? parsed : []; }
      catch { return [] as any[]; }
    })();
    const cmsFormEnabled = cmsPage?.status === 'published' && sections.some((section: any) =>
      section?.type === 'Umrah Enquiry 2026-27 Form' && section.hidden !== true && section.visible !== false);
    if (!cmsFormEnabled && !await isBlogPublishedWithForm(sourcePage, 'umrahRegistrationForm')) {
      return { success: false, error: 'This Umrah form is not available on this page.' };
    }
    const settings = await getFormsSettings();
    if (settings.formsData?.umrahRegistrationForm?.enabled === false) {
      return { success: false, error: 'This Umrah form is currently unavailable.' };
    }
    const enquiryNumber = enquiryReference('UM');
    const details = [
      `Page: ${sourcePage}`, `Airport: ${clean.airport}`, `Umrah Package: ${clean.packageTier}`,
      `Estimated Date of Travel: ${clean.travelDate}`, `Passengers: ${clean.passengers}`,
      `Days in Makkah: ${clean.makkahDays}`, `Days in Madinah: ${clean.madinahDays}`,
      ...(clean.postcode ? [`Postcode: ${clean.postcode}`] : []),
    ].join('\n');
    await db.insert(enquiries).values({
      enquiryNumber, type: 'quote_request', fullName: clean.name, email: clean.email,
      phone: clean.phone, preferredPackageType: clean.packageTier, adults: clean.passengers,
      message: details, sourceForm: 'Umrah Enquiry 2026-27 Form', status: 'new',
    });
    await recordPublicEnquiry('Umrah Enquiry 2026-27 Form', enquiryNumber);
    const emailResult = await dispatchAndStoreEnquiryEmail(enquiryNumber, 'Umrah Enquiry 2026-27 Form', {
      enquiryNumber, fullName: clean.name, email: clean.email, phone: clean.phone,
      postcode: clean.postcode,
      airport: clean.airport, packageTier: clean.packageTier, travelDate: clean.travelDate,
      passengers: clean.passengers, makkahDays: clean.makkahDays, madinahDays: clean.madinahDays,
      sourcePage,
    });
    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true, enquiryNumber, emailWarning: emailResult.error };
  } catch (error) {
    console.error('Umrah registration enquiry failed:', error);
    await recordSubmissionFailure('umrahRegistrationForm', error);
    return { success: false, error: 'Unable to save your enquiry. Please try again.' };
  }
}

type HajjRegistrationEnquiryInput = {
  name: string; email: string; phone: string; postcode: string; airport: string;
  packageTier: string; passengers: number; days: string; room: string;
  budget: string; sourcePage: string;
};

/** Standard Hajj form. Existing page assignments and email templates are unchanged. */
export async function submitHajjRegistrationEnquiryAction(data: HajjRegistrationEnquiryInput) {
  return submitHajjVariantEnquiry(data, 'standard');
}

/** YOSR form. Uses its own email template pair and source form in enquiries. */
export async function submitYosrHajjRegistrationEnquiryAction(data: HajjRegistrationEnquiryInput) {
  return submitHajjVariantEnquiry(data, 'yosr');
}

async function submitHajjVariantEnquiry(data: {
  name: string;
  email: string;
  phone: string;
  postcode: string;
  airport: string;
  packageTier: string;
  passengers: number;
  days: string;
  room: string;
  budget: string;
  sourcePage: string;
}, variant: 'standard' | 'yosr') {
  const isYosr = variant === 'yosr';
  const formName = isYosr ? 'YOSR Al Mashaer Hajj Form' : 'Hajj 2027 Registration Form';
  const formKey = isYosr ? 'yosrHajjForm' : 'hajjRegistrationForm';
  const sectionType = formName;
  const clean = {
    ...data,
    name: String(data.name || '').trim(),
    email: String(data.email || '').trim(),
    phone: String(data.phone || '').trim(),
    postcode: String(data.postcode || '').trim(),
    airport: String(data.airport || '').trim(),
    packageTier: String(data.packageTier || '').trim(),
    days: String(data.days || '').trim(),
    room: String(data.room || '').trim(),
    budget: String(data.budget || '').trim(),
  };
  const sourcePage = '/' + String(data.sourcePage || '').split('/').filter(Boolean).join('/') + '/';
  if (sourcePage.length > 255 || sourcePage.includes('..')) return { success: false, error: 'Invalid registration page.' };
  // The original five pages keep their built-in form until a CMS section is added.
  // Other pages may submit only if a published CMS page contains this visible section.
  const pageSlug = sourcePage === '/' ? '/' : sourcePage.replace(/\/$/, '');
  const cmsPage = await getPageBySlug(pageSlug);
  const cmsSections = (() => {
    if (!cmsPage?.sections) return [] as any[];
    if (Array.isArray(cmsPage.sections)) return cmsPage.sections;
    try { const parsed = JSON.parse(String(cmsPage.sections)); return Array.isArray(parsed) ? parsed : []; }
    catch { return [] as any[]; }
  })();
  // Registration forms are available only when an admin has added a visible
  // section to a published CMS page, even on the original five Hajj URLs.
  const cmsFormEnabled = cmsPage?.status === 'published' && cmsSections.some((section: any) =>
      section?.type === sectionType && section.hidden !== true && section.visible !== false);
  if (!cmsFormEnabled && !await isBlogPublishedWithForm(sourcePage, formKey)) {
    return { success: false, error: 'This registration form is not available on this page.' };
  }
  if (!validName(clean.name) || !validEmail(clean.email) || !isValidUkPhone(clean.phone) ||
      !clean.postcode || clean.postcode.length > 30 || !countOk(clean.passengers, 1) || clean.passengers > 100 ||
      [clean.airport, clean.packageTier, clean.days, clean.room, clean.budget].some(v => !v || v.length > 120)) {
    return { success: false, error: 'Please complete all fields with valid details. Phone must be +44 followed by 10 digits.' };
  }
  try {
    const settings = await getFormsSettings();
    if (settings.formsData?.[formKey]?.enabled === false) {
      return { success: false, error: 'This registration form is currently unavailable.' };
    }
    const enquiryNumber = enquiryReference(isYosr ? 'YS' : 'HJ');
    const details = [
      `Page: ${sourcePage}`, `Postcode: ${clean.postcode}`, `Airport: ${clean.airport}`,
      `Hajj Package: ${clean.packageTier}`, `Passengers: ${clean.passengers}`,
      `Number of Days: ${clean.days}`, `Room Size: ${clean.room}`, `Budget per person: ${clean.budget}`,
    ].join('\n');
    await db.insert(enquiries).values({
      enquiryNumber, type: 'quote_request', fullName: clean.name, email: clean.email,
      phone: clean.phone, preferredPackageType: clean.packageTier, adults: clean.passengers,
      message: details, sourceForm: formName, status: 'new',
    });
    await recordPublicEnquiry(formName, enquiryNumber);
    const emailResult = await dispatchAndStoreEnquiryEmail(enquiryNumber, formName, {
      enquiryNumber, fullName: clean.name, email: clean.email, phone: clean.phone,
      postcode: clean.postcode, airport: clean.airport, packageTier: clean.packageTier,
      passengers: clean.passengers, days: clean.days, room: clean.room, budget: clean.budget,
      sourcePage,
    });
    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true, enquiryNumber, emailWarning: emailResult.error };
  } catch (error) {
    console.error('Hajj 2027 registration enquiry failed:', error);
    await recordSubmissionFailure(formKey, error);
    return { success: false, error: 'Unable to save your enquiry. Please try again.' };
  }
}

/** The two short-form CMS sections reuse existing quote and flight enquiry tables,
 * existing admin/customer email routing, and the unified enquiries screen. */
async function isEnabledPublicSection(rawPath: string, sectionType: string) {
  const path = '/' + String(rawPath || '').split('/').filter(Boolean).join('/');
  if (path.length > 255 || path.includes('..')) return false;
  const page = await getPageBySlug(path);
  if (!page || page.status !== 'published') return false;
  let sections: any[] = [];
  try {
    const saved = typeof page.sections === 'string' ? JSON.parse(page.sections) : page.sections;
    if (Array.isArray(saved)) sections = saved;
  } catch { return false; }
  return sections.some(section => section?.type === sectionType && section.hidden !== true && section.visible !== false);
}

export async function submitPlanYourOwnPackageSectionAction(data: {
  fullName: string; email: string; phone: string; days: number; sourcePage: string;
}) {
  if (!data || !validName(data.fullName) || !validEmail(data.email) || !isValidUkPhone(data.phone) ||
      !Number.isSafeInteger(data.days) || data.days < 1 || data.days > 90) {
    return { success: false, error: 'Enter a valid name, email, UK phone and number of days (1 to 90).' };
  }
  if (!await isEnabledPublicSection(data.sourcePage, 'Plan Your Own Package Form'))
    return { success: false, error: 'This enquiry form is not available on this page.' };
  return submitQuoteEnquiryAction({
    fullName: data.fullName.trim(), email: data.email.trim(), phone: data.phone,
    packageType: 'Customized Package', numberOfPilgrims: 1,
    message: `Number of Days: ${data.days}\nPage: ${data.sourcePage}`,
    sourceFormName: 'Get a Free Quote Form',
  });
}

export async function submitFlightEnquirySectionAction(data: {
  fullName: string; email: string; phone: string;
  departureDate: string; returnDate: string; flightOption?: string; sourcePage: string;
}) {
  if (!data || !validName(data.fullName) || !validEmail(data.email) || !isValidUkPhone(data.phone))
    return { success: false, error: 'Enter a valid name, email and UK phone number.' };
  const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(new Date(s).getTime()) && new Date(s).toISOString().slice(0,10) === s;
  const today = new Date().toISOString().slice(0,10);
  if (!validDate(data.departureDate) || !validDate(data.returnDate) ||
      data.departureDate < today || data.returnDate < data.departureDate)
    return { success: false, error: 'Select valid travel and return dates. Return must be on or after departure.' };
  if (String(data.flightOption || '').length > 120) return { success: false, error: 'Invalid flight option.' };
  if (!await isEnabledPublicSection(data.sourcePage, 'Flight Enquiry Form'))
    return { success: false, error: 'This flight enquiry form is not available on this page.' };
  return submitFlightInquiry({
    fullName: data.fullName.trim(), email: data.email.trim(), phone: data.phone,
    // This six-field form does not collect airports. Never default to a fictitious route.
    originCity: 'Not specified', destinationCity: 'Not specified',
    departureDate: data.departureDate, returnDate: data.returnDate,
    tripType: data.flightOption?.toLowerCase().includes('one way') ? 'One-Way' : 'Round Trip',
    flightClass: 'Not specified', passengers: 1,
    message: `Flight Option: ${data.flightOption || 'Not specified'}\nPage: ${data.sourcePage}`,
    sourceFormName: 'Flight Booking Form',
  });
}

export async function submitQuoteEnquiryAction(data: {
  fullName: string;
  phone: string;
  email: string;
  packageType?: string;
  numberOfPilgrims?: number;
  message?: string;
  sourceFormName?: string;
}) {
  try {
    const { fullName, phone, email, packageType = 'Umrah Package', numberOfPilgrims = 1, message = '', sourceFormName } = data;

    if (!isValidUkPhone(phone)) return {success: false, error: 'Phone must use +44 followed by exactly 10 digits.'};
    if (!validName(fullName) || !validEmail(email) || !phone) {
      return { success: false, error: 'Full Name, Email, and Phone number are required.' };
    }

    if (!countOk(numberOfPilgrims,1) || (message||'').length > 5000) return {success:false,error:'Check the number of pilgrims and message length.'};
    const formName = allowedFormName(sourceFormName,
      ['Get a Free Quote', 'Get a Free Quote Form', 'Hajj Customize Form', 'Hajj Page Customize Form'], 'Get a Free Quote Form');
    const enquiryNumber = enquiryReference('QT');

    // 1. Insert into dedicated quote_enquiries table. Keep the dedicated
    // and unified records aligned so the admin CRUD operates on the same enquiry.
    await db.transaction(async (tx) => {
    await tx.insert(quoteEnquiries).values({
      enquiryNumber,
      fullName,
      phone,
      email,
      packageType,
      numberOfPilgrims,
      status: 'new',
    });

    // 2. Aggregate in unified enquiries table
    await tx.insert(enquiries).values({
      enquiryNumber,
      type: 'quote_request',
      fullName,
      email,
      phone,
      preferredPackageType: packageType,
      adults: numberOfPilgrims,
      message,
      sourceForm: enquiryFormLabel(formName),
      status: 'new',
    });
    });

    await recordPublicEnquiry(enquiryFormLabel(formName),enquiryNumber);

    // Dispatch Dual Emails (Admin Notification + User Confirmation)
    const emailResult = await dispatchAndStoreEnquiryEmail(enquiryNumber, 
      formName,
      {
        enquiryNumber,
        fullName,
        email,
        phone,
        packageType,
        numberOfPilgrims,
        message,
      }
    );

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return {
      success: true,
      enquiryNumber,
      emailWarning: emailResult.error,
      message: 'Thank you! Your quote request has been submitted. Our specialist will contact you shortly.',
    };
  } catch (error: any) {
    console.error('Error submitting quote enquiry:', error);
    await recordSubmissionFailure('quote',error);
    return { success: false, error: 'Failed to submit quote request. Please try again.' };
  }
}

export async function submitPackageBookingEnquiryAction(data: {
  packageId?: number;
  packageName?: string;
  packageType?: string;
  fullName: string;
  phone: string;
  email: string;
  postcode?: string;
  adults?: number;
  children?: number;
  infants?: number;
  startDate?: string;
  totalPrice?: string;
  message?: string;
  sourceFormName?: string;
}) {
  try {
    const {
      packageId,
      packageName = 'Umrah 2026 Package',
      packageType = '',
      fullName,
      phone,
      email,
      postcode = '',
      adults = 1,
      children = 0,
      infants = 0,
      startDate = '',
      totalPrice = '',
      message = '',
      sourceFormName,
    } = data;

    if (!isValidUkPhone(phone)) return {success: false, error: 'Phone must use +44 followed by exactly 10 digits.'};
    if (!validName(fullName) || !validEmail(email) || !phone) {
      return { success: false, error: 'Full Name, Email, and Phone number are required.' };
    }
    if (typeof postcode !== 'string' || postcode.length > 20) {
      return { success: false, error: 'Postcode must be 20 characters or fewer.' };
    }

    if (!countOk(adults, 1) || !countOk(children) || !countOk(infants)) {
      return { success: false, error: 'Enter valid adult, child and infant counts (0 to 99, with at least one adult).' };
    }
    if (typeof message !== 'string' || message.length > 5000) {
      return { success: false, error: 'Your additional message must be 5,000 characters or fewer.' };
    }
    const formName = allowedFormName(sourceFormName,
      ['Package Detail Page Booking Form', 'Umrah Package Booking Form', 'Hajj Package Booking Form',
        'Package Inquiry Form', 'Blog Detail Page', 'Destination Form', 'Plan Your Journey Form',
        'Book Umrah Package', 'Book Hajj'], 'Package Detail Page Booking Form');
    const bookingNumber = enquiryReference('BK');

    // 1. Insert into dedicated package_booking_enquiries table.
    await db.transaction(async (tx) => {
    await tx.insert(packageBookingEnquiries).values({
      bookingNumber,
      packageId,
      packageName,
      fullName,
      phone,
      email,
      postcode: postcode.trim(),
      adults,
      children,
      infants,
      startDate,
      totalPrice,
      status: 'new',
    });

    // 2. Aggregate in unified enquiries table
    await tx.insert(enquiries).values({
      enquiryNumber: bookingNumber,
      type: 'package_enquiry',
      fullName,
      email,
      phone,
      packageId,
      preferredPackageType: packageType ? `${packageName} (${packageType})` : packageName,
      adults,
      children,
      infants,
      departureMonth: startDate,
      status: 'new',
      sourceForm: enquiryFormLabel(formName),
      message: [message, postcode.trim() ? `Postcode: ${postcode.trim()}` : ''].filter(Boolean).join('\n'),
    });
    });

    await recordPublicEnquiry('Package Booking',bookingNumber);

    // Dispatch Dual Emails (Admin Notification + User Confirmation)
    const emailResult = await dispatchAndStoreEnquiryEmail(bookingNumber, 
      formName,
      {
        bookingNumber,
        packageName,
        fullName,
        email,
        phone,
        postcode: postcode.trim(),
        adults,
        children,
        infants,
        startDate,
        totalPrice,
        packageType: packageType || undefined,
        message,
      }
    );

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return {
      success: true,
      bookingNumber,
      emailWarning: emailResult.error,
      message: 'Your package booking request has been sent successfully!',
    };
  } catch (error: any) {
    console.error('Error submitting package booking enquiry:', error);
    await recordSubmissionFailure('package-booking',error);
    return { success: false, error: 'Failed to submit package booking. Please try again.' };
  }
}

export async function submitContactEnquiryAction(data: {
  fullName: string;
  email: string;
  phone: string;
  website?: string;
  subject?: string;
  packageType?: string;
  message: string;
  sourceFormName?: string;
}) {
  try {
    const { fullName, email, phone, website = '', subject = '', packageType = '', message, sourceFormName } = data;
    const cleanSubject = String(subject).trim().slice(0, 240);
    const savedMessage = cleanSubject ? `Subject: ${cleanSubject}\n\n${message}` : message;

    if (!validName(fullName) || !validEmail(email)) {
      return { success: false, error: 'Full Name and Email are required.' };
    }

    if (phone && phone !== '+44' && !isValidUkPhone(phone)) return {success:false,error:'Phone must use +44 followed by exactly 10 digits.'};

    if ((message||'').length > 5000) return {success:false,error:'Message must be 5000 characters or fewer.'};
    const formName = allowedFormName(sourceFormName,
      ['Contact Us Form', 'Contact Form', 'Get In Touch Form', 'Drop Us A Message Form', 'Contact Inquiry Form'], 'Contact Form');
    const ticketNumber = enquiryReference('TKT');

    // 1. Insert into dedicated contact_enquiries table.
    await db.transaction(async (tx) => {
    await tx.insert(contactEnquiries).values({
      ticketNumber,
      fullName,
      email,
      phone: phone || 'N/A',
      website,
      packageType,
      message: savedMessage,
      status: 'new',
    });

    // 2. Aggregate in unified enquiries table
    await tx.insert(enquiries).values({
      enquiryNumber: ticketNumber,
      type: 'general_contact',
      fullName,
      email,
      phone: phone || 'N/A',
      preferredPackageType: packageType || 'General Contact',
      message: savedMessage,
      sourceForm: enquiryFormLabel(formName),
      status: 'new',
    });
    });

    await recordPublicEnquiry('Contact Form',ticketNumber);

    // Dispatch Dual Emails (Admin Notification + User Confirmation)
    const emailResult = await dispatchAndStoreEnquiryEmail(ticketNumber, formName, {
      ticketNumber,
      fullName,
      email,
      phone,
      packageType,
      website,
      message,
      subject: cleanSubject,
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return {
      success: true,
      ticketNumber,
      emailWarning: emailResult.error,
      message: 'Thank you!.',
    };
  } catch (error: any) {
    console.error('Error submitting contact enquiry:', error);
    await recordSubmissionFailure('contact',error);
    return { success: false, error: 'Failed to send message. Please try again.' };
  }
}

export async function submitVisaEnquiryAction(data: {
  visaServiceId?: number;
  visaTitle?: string;
  fullName: string;
  email: string;
  phone: string;
  travelersCount?: number;
  nationality?: string;
  travelDate?: string;
  message?: string;
  sourceFormName?: string;
}) {
  try {
    const {
      visaServiceId,
      visaTitle = 'Saudi Tourist eVisa',
      fullName,
      email,
      phone,
      travelersCount = 1,
      nationality = 'British',
      travelDate = '',
      message = '',
      sourceFormName,
    } = data;

    if (!isValidUkPhone(phone)) return {success: false, error: 'Phone must use +44 followed by exactly 10 digits.'};
    if (!validName(fullName) || !validEmail(email) || !phone) {
      return { success: false, error: 'Full Name, Email, and Phone are required.' };
    }

    if (!countOk(travelersCount,1) || (message||'').length > 5000) return {success:false,error:'Check traveller count or message length.'};
    const formName = allowedFormName(sourceFormName, ['Visa Consultation Form', 'Umrah Visa Order Form'], 'Visa Consultation Form');
    const enquiryNumber = enquiryReference('VSA');

    await db.transaction(async (tx) => {
    await tx.insert(visaEnquiries).values({
      enquiryNumber,
      visaServiceId,
      visaTitle,
      fullName,
      email,
      phone,
      travelersCount,
      nationality,
      message,
      status: 'new',
    });

    await tx.insert(enquiries).values({
      enquiryNumber,
      type: 'visa_enquiry',
      fullName,
      email,
      phone,
      visaServiceId,
      preferredPackageType: visaTitle,
      adults: travelersCount,
      message,
      sourceForm: enquiryFormLabel(formName),
      status: 'new',
    });
    });

    await recordPublicEnquiry('Visa Enquiry',enquiryNumber);

    // Dispatch Dual Emails (Admin Notification + User Confirmation)
    const emailResult = await dispatchAndStoreEnquiryEmail(enquiryNumber, formName, {
      enquiryNumber,
      visaTitle,
      fullName,
      email,
      phone,
      travelersCount,
      nationality,
      travelDate,
      message,
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true, enquiryNumber, emailWarning: emailResult.error, message: 'Visa consultation request received!' };
  } catch (error: any) {
    console.error('Error submitting visa enquiry:', error);
    await recordSubmissionFailure('visa',error);
    return { success: false, error: 'Failed to submit visa enquiry.' };
  }
}

export async function submitQuoteRequest(formData: FormData) {
  const fullName = formData.get('fullName') as string;
  const email = formData.get('email') as string;
  const phone = formData.get('phone') as string;
  const packageType = (formData.get('packageType') as string) || 'Umrah Package';
  const numberOfPilgrims = parseInt((formData.get('adults') as string) || (formData.get('numberOfPilgrims') as string) || '1', 10);
  const message = (formData.get('message') as string) || '';

  return await submitQuoteEnquiryAction({ fullName, email, phone, packageType, numberOfPilgrims, message });
}

export async function submitPackageEnquiry(formData: FormData) {
  const fullName = formData.get('fullName') as string;
  const email = formData.get('email') as string;
  const phone = formData.get('phone') as string;
  const packageName = (formData.get('packageName') as string) || 'Package Enquiry';
  const message = (formData.get('message') as string) || '';

  return await submitPackageBookingEnquiryAction({ fullName, email, phone, packageName, message, sourceFormName: 'Package Inquiry Form' });
}

export async function getEnquiriesList() {
  await requireAdmin(['admin', 'enquiry_manager']);

  try {
    return await db.select().from(enquiries).where(isNull(enquiries.deletedAt)).orderBy(desc(enquiries.createdAt));
  } catch (error) {
    console.error('Failed to load unified enquiry records:', error);
    throw new Error('Unable to load CRM enquiries. Verify that all required database columns have been migrated.');
  }
}

export async function getQuoteEnquiriesList() {
  await requireAdmin(['admin', 'enquiry_manager']);

  try {
    return await db.select().from(quoteEnquiries).where(isNull(quoteEnquiries.deletedAt)).orderBy(desc(quoteEnquiries.createdAt));
  } catch {
    return [];
  }
}

export async function getPackageBookingEnquiriesList() {
  await requireAdmin(['admin', 'enquiry_manager']);

  try {
    return await db.select().from(packageBookingEnquiries).where(isNull(packageBookingEnquiries.deletedAt)).orderBy(desc(packageBookingEnquiries.createdAt));
  } catch {
    return [];
  }
}

export async function getContactEnquiriesList() {
  await requireAdmin(['admin', 'enquiry_manager']);

  try {
    return await db.select().from(contactEnquiries).where(isNull(contactEnquiries.deletedAt)).orderBy(desc(contactEnquiries.createdAt));
  } catch {
    return [];
  }
}

export async function submitFlightInquiry(data: {
  fullName: string;
  email: string;
  phone: string;
  originCity?: string;
  destinationCity?: string;
  departureDate?: string;
  returnDate?: string;
  tripType?: string;
  passengers?: number;
  flightClass?: string;
  message?: string;
  sourceFormName?: string;
}) {
  try {
    const {
      fullName,
      email,
      phone,
      originCity = 'London (LHR)',
      destinationCity = 'Jeddah (JED)',
      departureDate = '',
      returnDate = '',
      tripType = 'Round Trip',
      passengers = 1,
      flightClass = 'Economy',
      message = '',
      sourceFormName,
    } = data;

    if (!isValidUkPhone(phone)) return {success: false, error: 'Phone must use +44 followed by exactly 10 digits.'};
    if (!validName(fullName) || !validEmail(email) || !phone) {
      return { success: false, error: 'Full Name, Email, and Phone are required.' };
    }

    if (!countOk(passengers,1) || (message||'').length > 5000) return {success:false,error:'Check passenger count or message length.'};
    const formName = allowedFormName(sourceFormName, ['Flight Booking Form', 'Flights Booking Inquiry Form'], 'Flight Booking Form');
    const enquiryNumber = enquiryReference('FLT');

    await db.transaction(async (tx) => {
    await tx.insert(flightEnquiries).values({
      enquiryNumber,
      fullName,
      email,
      phone,
      originCity,
      destinationCity,
      departureDate,
      returnDate,
      tripType,
      passengers,
      flightClass,
      message,
      status: 'new',
    });

    await tx.insert(enquiries).values({
      enquiryNumber,
      type: 'flight_enquiry',
      fullName,
      email,
      phone,
      preferredPackageType: `Flight: ${originCity} to ${destinationCity}`,
      adults: passengers,
      departureMonth: departureDate,
      message,
      sourceForm: enquiryFormLabel(formName),
      status: 'new',
    });
    });

    await recordPublicEnquiry('Flight Enquiry',enquiryNumber);

    // Dispatch Dual Emails (Admin Notification + User Confirmation)
    const emailResult = await dispatchAndStoreEnquiryEmail(enquiryNumber, formName, {
      enquiryNumber,
      fullName,
      email,
      phone,
      originCity,
      destinationCity,
      departureDate,
      returnDate,
      tripType,
      passengers,
      flightClass,
      message,
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true, enquiryNumber, emailWarning: emailResult.error, message: 'Flight booking request received!' };
  } catch (error: any) {
    console.error('Error submitting flight enquiry:', error);
    await recordSubmissionFailure('flight',error);
    return { success: false, error: 'Failed to submit flight enquiry.' };
  }
}

export async function getFlightEnquiriesList() {
  await requireAdmin(['admin', 'enquiry_manager']);

  try {
    return await db.select().from(flightEnquiries).where(isNull(flightEnquiries.deletedAt)).orderBy(desc(flightEnquiries.createdAt));
  } catch {
    return [];
  }
}

export async function getVisaEnquiriesList() {
  await requireAdmin(['admin', 'enquiry_manager']);

  try {
    return await db.select().from(visaEnquiries).where(isNull(visaEnquiries.deletedAt)).orderBy(desc(visaEnquiries.createdAt));
  } catch {
    return [];
  }
}

type EnquiryRow = typeof enquiries.$inferSelect;

async function syncDedicatedEnquiryStatus(row: EnquiryRow, status: string): Promise<void> {
  const updatedAt = new Date();
  switch (row.type) {
    case 'quote_request':
      await db.update(quoteEnquiries).set({ status, updatedAt }).where(eq(quoteEnquiries.enquiryNumber, row.enquiryNumber));
      break;
    case 'package_enquiry':
      await db.update(packageBookingEnquiries).set({ status, updatedAt }).where(eq(packageBookingEnquiries.bookingNumber, row.enquiryNumber));
      break;
    case 'general_contact':
      await db.update(contactEnquiries).set({ status, updatedAt }).where(eq(contactEnquiries.ticketNumber, row.enquiryNumber));
      break;
    case 'visa_enquiry':
      await db.update(visaEnquiries).set({ status, updatedAt }).where(eq(visaEnquiries.enquiryNumber, row.enquiryNumber));
      break;
    case 'flight_enquiry':
      await db.update(flightEnquiries).set({ status, updatedAt }).where(eq(flightEnquiries.enquiryNumber, row.enquiryNumber));
      break;
  }
}

async function deleteDedicatedEnquiry(row: EnquiryRow): Promise<void> {
  const deletedAt = new Date();
  switch (row.type) {
    case 'quote_request':
      await db.update(quoteEnquiries).set({ deletedAt, updatedAt: deletedAt }).where(eq(quoteEnquiries.enquiryNumber, row.enquiryNumber));
      break;
    case 'package_enquiry':
      await db.update(packageBookingEnquiries).set({ deletedAt, updatedAt: deletedAt }).where(eq(packageBookingEnquiries.bookingNumber, row.enquiryNumber));
      break;
    case 'general_contact':
      await db.update(contactEnquiries).set({ deletedAt, updatedAt: deletedAt }).where(eq(contactEnquiries.ticketNumber, row.enquiryNumber));
      break;
    case 'visa_enquiry':
      await db.update(visaEnquiries).set({ deletedAt, updatedAt: deletedAt }).where(eq(visaEnquiries.enquiryNumber, row.enquiryNumber));
      break;
    case 'flight_enquiry':
      await db.update(flightEnquiries).set({ deletedAt, updatedAt: deletedAt }).where(eq(flightEnquiries.enquiryNumber, row.enquiryNumber));
      break;
  }
}

const ALLOWED_ENQUIRY_STATUSES = [
  'new', 'contacted', 'qualified', 'quotation_sent',
  'followup_required', 'booked', 'closed', 'spam',
] as const;

export async function updateEnquiryStatus(enquiryId: number, status: string, internalNotes?: string): Promise<void> {
  const actor = await requireAdmin(['admin', 'enquiry_manager']);
  if (!Number.isSafeInteger(enquiryId) || enquiryId < 1 ||
      !ALLOWED_ENQUIRY_STATUSES.some((allowed) => allowed === status)) {
    throw new Error('Invalid enquiry or status.');
  }
  // Restricted accounts cannot modify internal notes, even by calling the action directly.
  if (actor.role === 'enquiry_manager' && internalNotes !== undefined) {
    throw new Error('Enquiry managers may update status only.');
  }

  const validatedStatus = status as (typeof ALLOWED_ENQUIRY_STATUSES)[number];
  try {
    const found = await db.select().from(enquiries).where(and(eq(enquiries.id, enquiryId), isNull(enquiries.deletedAt))).limit(1);
    const row = found[0];
    if (!row) throw new Error(`Enquiry ${enquiryId} was not found.`);

    await syncDedicatedEnquiryStatus(row, validatedStatus);
    await db.update(enquiries).set({
      status: validatedStatus,
      ...(internalNotes === undefined ? {} : { internalNotes }),
      updatedAt: new Date(),
    }).where(eq(enquiries.id, enquiryId));

    // Audit through an internal-only helper; exposing a general audit-writing Server
    // Action to the restricted role would allow it to forge unrelated events.
    try {
      await writeEnquiryStatusAudit({
        actor,
        enquiryNumber: row.enquiryNumber,
        fullName: row.fullName,
        previousStatus: row.status,
        newStatus: validatedStatus,
      });
    } catch (auditError) {
      console.warn('Enquiry status updated but audit logging failed:', auditError);
    }

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
  } catch (error) {
    console.error('Error updating enquiry status:', error);
    throw error;
  }
}

export async function deleteEnquiryAction(id: number): Promise<{ success: boolean; error?: string }> {
  await requireAdmin(['admin']);

  try {
    const found = await db.select().from(enquiries).where(and(eq(enquiries.id, id), isNull(enquiries.deletedAt))).limit(1);
    const row = found[0];
    if (!row) return { success: false, error: 'Enquiry not found.' };

    await deleteDedicatedEnquiry(row);
    const deletedAt = new Date();
    await db.update(enquiries).set({ deletedAt, updatedAt: deletedAt }).where(eq(enquiries.id, id));

    await logAdminActivityAction({
      type: 'enquiries',
      action: 'Deleted Form Enquiry',
      details: `Removed enquiry ${row.enquiryNumber} (${row.fullName})`,
      previousEntry: row,
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting enquiry:', error);
    return { success: false, error: error.message || 'Failed to delete enquiry.' };
  }
}

export async function bulkDeleteEnquiryAction(ids: number[]): Promise<{ success: boolean; deleted: number; error?: string }> {
  await requireAdmin(['admin']);

  try {
    const validIds = [...new Set(ids)].filter(id => Number.isSafeInteger(id) && id > 0).slice(0, 500);
    if (validIds.length === 0) return { success: true, deleted: 0 };

    const rows = await db.select().from(enquiries).where(and(inArray(enquiries.id, validIds), isNull(enquiries.deletedAt)));
    if (rows.length === 0) return { success: true, deleted: 0 };

    for (const row of rows) {
      await deleteDedicatedEnquiry(row);
    }
    const deletedAt = new Date();
    await db.update(enquiries).set({ deletedAt, updatedAt: deletedAt }).where(inArray(enquiries.id, rows.map(row => row.id)));

    await logAdminActivityAction({
      type: 'enquiries',
      action: 'Bulk Deleted Form Enquiries',
      details: `Soft-deleted ${rows.length} form enquiry records`,
      previousEntry: rows,
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true, deleted: rows.length };
  } catch (error: any) {
    console.error('Error bulk deleting enquiries:', error);
    return { success: false, deleted: 0, error: error.message || 'Failed to delete selected queries.' };
  }
}

export async function markEnquiriesReadAction(ids: number[]): Promise<{ success: boolean; error?: string }> {
  await requireAdmin(['admin']);

  try {
    if (!ids || ids.length === 0) return { success: true };
    const rows = await db.select().from(enquiries).where(and(inArray(enquiries.id, ids), isNull(enquiries.deletedAt)));
    await Promise.all(rows.map((row) => syncDedicatedEnquiryStatus(row, 'contacted')));
    await db.update(enquiries).set({ status: 'contacted', updatedAt: new Date() }).where(inArray(enquiries.id, ids));

    await logAdminActivityAction({
      type: 'enquiries',
      action: 'Marked Enquiries Contacted',
      details: `Marked ${rows.length} form enquiry records as contacted`,
      previousEntry: rows.map((row) => ({ id: row.id, enquiryNumber: row.enquiryNumber, status: row.status })),
      newEntry: rows.map((row) => ({ id: row.id, enquiryNumber: row.enquiryNumber, status: 'contacted' })),
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true };
  } catch (error: any) {
    console.error('Error marking enquiries read:', error);
    return { success: false, error: error.message || 'Failed to mark as read.' };
  }
}

export async function deleteEnquiriesBulkAction(ids: number[]): Promise<{ success: boolean; error?: string }> {
  await requireAdmin(['admin']);

  try {
    if (!ids || ids.length === 0) return { success: true };
    const rows = await db.select().from(enquiries).where(and(inArray(enquiries.id, ids), isNull(enquiries.deletedAt)));
    await Promise.all(rows.map(deleteDedicatedEnquiry));
    const deletedAt = new Date();
    await db.update(enquiries).set({ deletedAt, updatedAt: deletedAt }).where(inArray(enquiries.id, rows.map(row => row.id)));

    await logAdminActivityAction({
      type: 'enquiries',
      action: 'Deleted Enquiries in Bulk',
      details: `Soft-deleted ${rows.length} form enquiry records`,
      previousEntry: rows,
    });

    revalidatePath('/admin/enquiries');
    revalidatePath('/admin/dashboard');
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting enquiries:', error);
    return { success: false, error: error.message || 'Failed to delete enquiries.' };
  }
}
