"use client";



import { Fragment, useState, useEffect, useRef, useContext, Suspense } from 'react';

import Link from 'next/link';

import { usePathname, useSearchParams } from 'next/navigation';
import AdminLayout from '@/components/admin/AdminLayout';

import { Field, FieldLabel } from '@/components/ui/field';

import { Switch } from '@/components/ui/switch';

import { getPageById, getGuidesList, savePageAction, type GuideCategory } from '@/actions/pageActions';
import { getHajjGuideGridAdminItems, type HajjGuideGridItem } from '@/actions/hajjGuideGridActions';
import { getVisaProcessingById, saveVisaProcessingAction } from '@/actions/visaProcessingActions';

import { getAllPackages } from '@/actions/packageActions';
import { getHotelAdminData } from '@/actions/hotelActions';
import { hotelCategoryMatchesSection } from '@/lib/hotelSectionSelection';
import { getDestinations } from '@/actions/destinationActions';

import { getPackageCategories } from '@/actions/packageCategoryActions';

import ConfirmModal, { ConfirmModalConfig } from '@/components/ui/ConfirmModal';

import { Trash2, Upload, Settings, MoveUp, MoveDown, ArrowUp, ArrowDown, GripVertical, ArrowLeft, ArrowRight, Plus, RefreshCw, Image as ImageIcon, Eye } from 'lucide-react';

import AdminPackageDetailModal from '@/components/admin/AdminPackageDetailModal';

import { uploadFile, uploadFileToFtp, generateAutoAltText } from '@/lib/uploadClient';

import SeoCenterModal from '@/components/admin/SeoCenterModal';
import PdfEmbedEditorFields from '@/components/admin/PdfEmbedEditorFields';

import TiptapEditor from '@/components/admin/TiptapEditor';
import PackageHotelCardsEditor from '@/components/admin/PackageHotelCardsEditor';
import { getPackageHotelEntries } from '@/lib/packageHotelEntries';

import SeoSettingsForm, { SeoSettings } from '@/components/admin/SeoSettingsForm';

import ImageUploadWidget from '@/components/admin/ImageUploadWidget';
import VideoUploadWidget from '@/components/admin/VideoUploadWidget';
import VideoLibraryPicker from '@/components/admin/VideoLibraryPicker';
import { PILGRIMAGE_OFFERS_DEFAULTS } from '@/components/PilgrimageOffersSection';
import HomepageSideBannerFields, { DEFAULT_HOMEPAGE_SIDE_BANNERS, readHomepageSideBanners } from '@/components/admin/HomepageSideBannerFields';
import { DEFAULT_FEATURED_TRAVEL_SECTION } from '@/lib/featuredTravelExperiences';

import { formatTravelMonth } from '@/lib/packageHelpers';
import { PageSectionBuilderContext, type SharedPageSectionItem } from '@/components/admin/pageSectionBuilderContext';



/** Extract a YouTube video ID from watch / youtu.be / shorts / live / embed URLs (or a raw ID). */

function getYouTubeVideoId(value: string): string | null {

  if (!value) return null;

  const trimmed = value.trim();

  try {

    const url = new URL(trimmed);

    const host = url.hostname.replace(/^www\./, '');

    if (host === 'youtu.be') return url.pathname.slice(1).split('/')[0] || null;

    if (!host.endsWith('youtube.com') && !host.endsWith('youtube-nocookie.com')) return null;

    if (url.pathname === '/watch') return url.searchParams.get('v');

    const parts = url.pathname.split('/').filter(Boolean);

    if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') return parts[1] || null;

    return null;

  } catch {

    return /^[a-zA-Z0-9_-]{11}$/.test(trimmed) ? trimmed : null;

  }

}



/** Filter packages for the Packages Selector dropdown based on the chosen category. */

function sectionPackageType(secType: string, pageSlug: string): 'hajj' | 'umrah' {
  if (secType === 'Hajj Packages' || secType === 'Upcoming Hajj Packages') return 'hajj';
  if (secType === 'Umrah Packages' || secType === 'Umrah Packages Grid' || secType === 'Upcoming Umrah Packages') return 'umrah';
  return /hajj/i.test(pageSlug) ? 'hajj' : 'umrah';
}

function filterPackagesForCategory(secType: string, selectedCategory: string, packages: any[], pageSlug = ''): any[] {
  const isHajjSection = sectionPackageType(secType, pageSlug) === 'hajj';

  return (packages || []).filter((p) => {

    if (secType === 'Sold Out Packages') {

      if (p.status !== 'sold_out') return false;

    } else if (p.type !== (isHajjSection ? 'hajj' : 'umrah')) {

      return false;

    }

    if (!selectedCategory) return false;

    if (selectedCategory === 'all') return true;

    if (selectedCategory === 'none') return p.categoryId == null;

    return Number(p.categoryId) === Number(selectedCategory);

  });

}



type SectionMeta = {

  type: string;

  description: string;

  pages: string[];

};



type SectionCategory = {

  category: string;

  icon: string;

  items: SectionMeta[];

};



const SECTION_CATALOG: SectionCategory[] = [
  {

    category: 'Homepage',

    icon: '🏠',

    items: [

      { type: 'Homepage Hero Banner', description: 'Full-width hero header with background image, title, subtext, badges, and quote calculator.', pages: ['Homepage'] },

      { type: 'Who We Are', description: 'Split layout with agency intro text, trust quote badge, and animated stat counters.', pages: ['Homepage'] },

      { type: 'Umrah Packages', description: 'Featured Umrah package cards with CTA button and price teaser.', pages: ['Homepage'] },

      { type: 'Travel Services', description: 'Interactive service icon grid (Umrah, Hajj, Visa, Flights, Hotels…).', pages: ['Homepage'] },

      { type: 'What We Provide', description: 'Numbered feature list alongside a full-height image — showcases key value props. Image doubles as a click-to-play embedded video (YouTube/live/Vimeo/MP4).', pages: ['Homepage'] },

      { type: 'Accreditations Bar', description: 'Logo bar of accreditation bodies (IATA, TICO, ACTA, Saudi Ministry).', pages: ['Homepage'] },

      { type: 'Hajj Packages', description: 'Database-driven Hajj package cards with full details and booking form.', pages: ['Homepage'] },

      { type: 'Sold Out Packages', description: 'Display previously sold out luxury packages.', pages: ['Homepage'] },
      { type: 'Sold Out Hajj Packages', description: 'Automatically display every visible Hajj package marked Sold Out. Per-section PNG/JPG badge.', pages: ['Any Page'] },
      { type: 'Sold Out Umrah Packages', description: 'Automatically display every visible Umrah package marked Sold Out. Per-section PNG/JPG badge.', pages: ['Any Page'] },

      { type: 'Visa Solutions', description: 'Visa type cards (Tourist, Business, Umrah, Hajj) with features and apply CTA.', pages: ['Homepage'] },

      { type: 'Testimonials', description: 'Google Reviews carousel with star rating, review count, and testimonial cards from happy pilgrims.', pages: ['Homepage'] },

      { type: 'Airlines', description: 'Infinite scrolling logo marquee of airline partner brands.', pages: ['Homepage'] },

      { type: 'Travel Organization', description: 'Infinite scrolling logo marquee of travel organizations.', pages: ['Homepage'] },

      { type: 'Hotels', description: 'Infinite scrolling hotel logo carousel with a configurable View All link.', pages: ['Homepage', 'Any Page'] },

      { type: 'Airlines & Hotels', description: 'Combined section: Airlines carousel (left) + Hotels carousel (right) side-by-side in one block.', pages: ['Homepage', 'Any Page'] },

      { type: 'Contact', description: 'Animated Contact with dual notification (admin + user confirmation email).', pages: ['Homepage'] },

    ],

  },

  {

    category: 'Travel Promotions',

    icon: '🌍',

    items: [

      { type: 'Featured Travel Experiences', description: 'Four editable promotional cards for Al Aqsa + Umrah, special airfares, halal cruises and worldwide holidays. Can be placed on any page.', pages: ['Any Page'] },

    ],

  },

  {

    category: 'About & Trust',

    icon: '🏛',

    items: [

      { type: 'Intro', description: 'Simple eyebrow + heading + body text intro block for any page.', pages: ['About', 'Any Page'] },

      { type: 'Stats Grid', description: 'Horizontal KPI stat counters (e.g. 72K+ Travelers, 25+ Years).', pages: ['About', 'Homepage'] },

      { type: 'Certifications Flip Cards', description: 'Flip-card grid showing certifications and credentials front & back.', pages: ['About'] },

    ],

  },

  {

    category: 'Packages (Umrah & Hajj)',

    icon: '🕋',

    items: [

      { type: 'Umrah Packages Grid', description: 'Database-driven Umrah package cards with price, hotel rating, and booking CTA.', pages: ['Umrah Packages', 'Homepage'] },

      { type: 'Hajj Services Grid', description: '4-column icon grid showcasing Hajj services (e.g. Pre-Hajj Meet-up, Buffet Meals, Transport, Scholar).', pages: ['Hajj Packages'] },


      { type: 'Package Detail Blocks', description: 'Display real package detail data: flights, hotels, occupancy prices and inclusions for a selected package.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },
      { type: 'Package Flight Details', description: 'Show the selected package flight route from its detail record.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },
      { type: 'Package Hotel Details', description: 'Show selected package accommodation details and images.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },
      { type: 'Package Occupancy Prices', description: 'Show live occupancy prices for the selected package.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },
      { type: 'Package Inclusions', description: 'Show what is included in the selected package.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },
      { type: 'Package Detail Gallery', description: 'Display images from the selected package detail gallery.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },
      { type: 'Package Brochure', description: 'Display 1 or more promotional package brochure flyers/images with responsive grid and centered single view.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },

      { type: 'Gallery', description: 'Responsive masonry gallery with image lightbox, navigation, and embedded videos.', pages: ['Gallery', 'Any Page'] },

      { type: 'Packages Content (Rich Text)', description: 'Rich text editor with HTML support to describe Umrah & Hajj packages.', pages: ['Hajj Packages', 'Umrah Packages'] },

    ],

  },

  {

    category: 'Visa & Saudi',

    icon: '🪪',

    items: [

      { type: 'Umrah Visa Requirements', description: 'Editable requirements list, notes, and notices for the Umrah Visa page.', pages: ['Saudi Visa'] },
      { type: 'Umrah Visa Order Form', description: 'Editable Umrah Visa order form and help panel.', pages: ['Saudi Visa'] },
      { type: 'Umrah Visa Services Overview', description: 'Editable Umrah visa service comparison table and document image.', pages: ['Saudi Visa'] },
      { type: 'Umrah Visa Document Guide', description: 'Editable passport/document correct-format guide with four examples.', pages: ['Saudi Visa'] },

      { type: 'ProcessStepsSection', description: 'Process step cards with editable contact details and a background image.', pages: ['Saudi Visa', 'Any Page'] },

    ],

  },

  {

    category: 'Airlines & Flights',

    icon: '✈️',

    items: [

      { type: 'Available Flights Grid', description: 'Live flight route cards with fare, airline, and availability status.', pages: ['Airlines'] },
      { type: 'Available Seats', description: 'Responsive flight seat availability cards with airline logos, dates, routes, baggage, fares, and booking links.', pages: ['Airlines', 'Any Page'] },

      { type: 'Flight & Accommodation', description: 'Two-panel travel summary with editable flights, dates, hotels, transport, and tent details.', pages: ['Hajj Packages', 'Umrah Packages', 'Any Page'] },

      { type: 'Flight Assistance CTA', description: 'Full-width CTA encouraging visitors to contact the flight desk.', pages: ['Airlines'] },

    ],

  },

  {
    category: 'Hotel Directory',
    icon: '🏨',
    items: [
      { type: 'Makkah Hotels Directory', description: 'Select a published Makkah category, then choose and reorder the hotels displayed on this page.', pages: ['Hotels', 'Any Page'] },
      { type: 'Madinah Hotels Directory', description: 'Select a published Madinah category, then choose and reorder the hotels displayed on this page.', pages: ['Hotels', 'Any Page'] },
    ],
  },

  {

    category: 'Dynamic Forms',

    icon: '📝',

    items: [

      { type: 'Plan Your Own Package Form', description: 'Compact three-column package enquiry with Name, Email, Phone and Days. Sends to existing quote enquiries and email templates.', pages: ['Any Page', 'Homepage', 'Umrah Packages', 'Hajj Packages'] },

      { type: 'Flight Enquiry Form', description: 'Six-field flight enquiry, dates and flight option, using the existing flight enquiries and email templates.', pages: ['Any Page', 'Homepage', 'Airlines'] },

      { type: 'Quote Form', description: 'Dynamic CMS controlled get a free quote form.', pages: ['Any Page'] },

      { type: 'Package Inquiry Form', description: 'Dynamic CMS controlled package inquiry form.', pages: ['Any Page'] },

      { type: 'Package Detail Form', description: 'Dynamic CMS controlled package detail booking form.', pages: ['Any Page'] },

      { type: 'Visa Consultation Form', description: 'Dynamic CMS controlled visa consultation form.', pages: ['Any Page'] },

      { type: 'Flight Booking Form', description: 'Dynamic CMS controlled flight quote form.', pages: ['Airlines', 'Any Page'] },

      { type: 'Contact Us Form', description: 'Dynamic CMS controlled contact us form.', pages: ['Any Page'] },

      { type: 'Drop Us A Message Form', description: 'Dynamic CMS controlled drop us a message form.', pages: ['Any Page'] },

    ]

  },

  {

    category: 'Contact',

    icon: '📞',

    items: [

      { type: 'Contact Info Cards', description: 'Office address cards with phone, email, and map links for each location.', pages: ['Contact'] },

      { type: 'Contact Maps', description: 'Embedded dual Google Maps iframes for head office and branch locations.', pages: ['Contact'] },

    ],

  },

  {

    category: 'Blog & News',

    icon: '📝',

    items: [

      { type: 'Latest Blogs Grid', description: 'Grid of published blog posts with thumbnails, titles, excerpts, dates, and author badges.', pages: ['Blogs', 'Homepage', 'Any Page'] },

    ],

  },

  {

    category: 'Reviews & Testimonials',

    icon: '⭐',

    items: [

      { type: 'Testimonials', description: 'Google Reviews carousel with star rating, review count, and testimonial cards from happy pilgrims.', pages: ['Homepage', 'Hajj Packages', 'Umrah Packages', 'Any Page'] },

    ],

  },

  {

    category: 'Content & Layout',

    icon: '📄',

    items: [

      { type: 'FAQ', description: 'Responsive accordion FAQ block with editable questions and answers.', pages: ['Any Page'] },

      { type: 'Guide', description: 'Responsive step-by-step guide cards with selectable SVG icons and Learn More links.', pages: ['Any Page', 'Homepage'] },
      { type: 'UK-GLOBAL HAJJ GUIDE 2027', description: 'Four-column Hajj guide image tiles. Select exactly which managed grid cards appear, with URLs set in Hajj Guide Grids.', pages: ['Any Page', 'Homepage'] },

      { type: 'Services Grid', description: 'Icon + heading + description service tiles in a responsive grid.', pages: ['About', 'Any Page'] },

      { type: 'Banner 4 Grids', description: 'Reusable responsive icon and title cards. Editable items, order and positioning; works on any CMS page.', pages: ['Any Page', 'Homepage', 'Hajj Packages', 'Umrah Packages'] },

      { type: 'Banner Logo', description: 'Upload a page-specific logo and display it inside this page\'s shared hero banner.', pages: ['Any Page'] },

      { type: 'Umrah Enquiry 2026-27 Form', description: 'Reusable 10-field Umrah enquiry section with separate admin/customer email templates.', pages: ['Any Page', 'Umrah Packages', 'Homepage'] },

      { type: 'Hajj 2027 Registration Form', description: 'Reusable 10-field Hajj enquiry form with global form fields and separate admin/customer email templates. Place and reorder on any CMS page.', pages: ['Any Page', 'Hajj Packages', 'Homepage'] },
      { type: 'YOSR Al Mashaer Hajj Form', description: 'Branded 10-field YOSR Hajj form with independent admin/customer email templates. Reusable on any published page.', pages: ['Any Page', 'Hajj Packages', 'Homepage'] },

      { type: 'Image+Text', description: 'Split image-and-text block with eyebrow, heading, body, and optional CTA.', pages: ['Any Page'] },

      { type: 'Text Block (Rich Text)', description: 'Free-form rich text editor block for long-form content.', pages: ['Any Page'] },

      { type: 'HTML Widget', description: 'WordPress-style Custom HTML widget. Paste raw HTML, CSS, iframes, or embed snippets — rendered as HTML on the frontend (never as raw tags).', pages: ['Any Page'] },

      { type: 'PDF Embed Preview', description: 'Inline PDF viewer with optional eyebrow, heading, alignment (Left or Center), and Media Library or direct URL source.', pages: ['Any Page'] },

      { type: 'Elegant Text Content', description: 'Two-column section with text on the left, an image on the right, and an optional button.', pages: ['Any Page'] },

      { type: 'Elegant Video Section', description: 'Two-column section with text on the left, a YouTube or uploaded MP4 video on the right, and an optional button.', pages: ['Any Page'] },

      { type: 'Video Grid', description: 'Responsive grid of YouTube videos with an editable heading and subheading.', pages: ['Any Page'] },

      { type: 'Pilgrimage Offers & Quick Links', description: 'Two matching pink offer panels with image, feature checklist, three quick-link cards, Hajj CTA, editable slugs, and a centered eyebrow and heading.', pages: ['Any Page', 'Homepage', 'Hajj Packages', 'Umrah Packages'] },

    ],

  },

  {

    category: 'Destinations',

    icon: '🌍',

    items: [

      { type: 'Destinations Grid', description: 'Database-driven destination cards with looping image sliders.', pages: ['Destinations'] },

    ],

  },

];



const DEFAULT_HOMEPAGE_VISA_CARDS = [

  { country: 'Indian', passportLabel: 'Passport', price: '£145', flag: '🇮🇳', flagImage: '', slug: 'indian-passport' },

  { country: 'Pakistani', passportLabel: 'Passport', price: '£170', flag: '🇵🇰', flagImage: '', slug: 'pakistani-passport' },

  { country: 'British', passportLabel: 'Passport', price: '£150', flag: '🇬🇧', flagImage: '', slug: 'british-passport' },

  { country: 'Bangladeshi', passportLabel: 'Passport', price: '£185', flag: '🇧🇩', flagImage: '', slug: 'bangladeshi-passport' },

  { country: 'Afghan', passportLabel: 'Passport (with BRN)', price: '£190', flag: '🇦🇫', flagImage: '', slug: 'afghan-passport' },

  { country: 'British Tourist', passportLabel: '(1 Year)', price: '£115', flag: '🇬🇧', flagImage: '', slug: 'british-tourist-1-year' },

  { country: 'ETA. Saudi Visa', passportLabel: '', price: '£29', flag: '🇸🇦', flagImage: '', slug: 'eta-saudi-visa' },

];

const DEFAULT_UMRAH_VISA_FORM_FIELDS = [
  { id: 'name', label: 'Name', type: 'text', placeholder: 'Enter your full name', required: true },
  { id: 'email', label: 'Email', type: 'email', placeholder: 'Enter your email address', required: true },
  { id: 'mobile', label: 'Mobile Number', type: 'tel', placeholder: 'Enter your mobile number', required: true },
  { id: 'quantity', label: 'Quantity', type: 'number', placeholder: 'Enter number of travellers', required: true },
  { id: 'travelDate', label: 'Travel Date', type: 'date', placeholder: 'mm/dd/yyyy', required: true },
];

const UMRAH_VISA_ICON_OPTIONS = [
  'FileText', 'Image', 'Contact', 'CalendarDays', 'Fingerprint', 'Smartphone',
  'Info', 'Zap', 'MessageCircle', 'ShieldCheck', 'UserRound', 'Plane',
  'MapPin', 'Clock', 'CreditCard', 'CheckCircle', 'ClipboardList', 'Headphones',
  'Globe', 'BookOpen', 'Building2', 'BadgeCheck', 'HeartHandshake', 'FileCheck2',
];

const DEFAULT_UMRAH_VISA_REQUIREMENTS = [
  { icon: 'FileText', title: 'All Nationality Passport Holders', description: 'Passport copy in PDF format.' },
  { icon: 'Image', title: 'Photo', description: 'Passport size photo with white background (1).' },
  { icon: 'Contact', title: 'Non UK-British Passport Holders', description: 'UK Visa BRP card front page required (Biometric UK Residence Permit).' },
  { icon: 'CalendarDays', title: 'Passport Validity', description: 'Your passport must be valid for at least 7 months from the date of departure.' },
  { icon: 'Fingerprint', title: 'Saudi Biometric Application', description: 'Fingerprints confirmation is compulsory for all nationalities (including British-UK passport holders).' },
  { icon: 'Smartphone', title: 'Mobile Application', description: 'Both iOS users and Android users can use this application.' },
];

const DEFAULT_UMRAH_VISA_DOCUMENT_CARDS = [
  { image: '/img/saudi-visa-2.webp', tone: 'good', title: 'Good Example', bullets: ['Shows all 4 corners', 'All details are fully legible', 'Passport is signed'] },
  { image: '/img/saudi-visa-2.webp', tone: 'bad', title: 'Photo is Cut Off', bullets: ["A portion of your passport isn't visible."] },
  { image: '/img/saudi-visa-2.webp', tone: 'bad', title: 'Missing Signature', bullets: ['Passport is not signed.', "If your signature is on a separate page, make sure it's in the photo."] },
  { image: '/img/saudi-visa-2.webp', tone: 'bad', title: 'Text is Hard to Read', bullets: ['Light reflections', 'Shadows', 'Blurry text', 'Please take your photo in a well-lit area.'] },
];

const GUIDE_ICON_OPTIONS = [
  'FilePenLine', 'WalletCards', 'Package', 'ShoppingCart', 'Fingerprint',
  'HeartPulse', 'FileText', 'ShieldCheck', 'UserRound', 'Plane', 'MapPin',
  'CalendarDays', 'CreditCard', 'CheckCircle', 'BookOpen', 'Building2',
];

const DEFAULT_GUIDE_STEPS = [
  { number: 1, icon: 'FilePenLine', title: 'Registration', detail: 'Create your account and get started in just a few clicks.', buttonLabel: 'Learn More', slug: '#' },
  { number: 2, icon: 'WalletCards', title: 'Verification & eWallet', detail: 'Verify your identity and set up your eWallet securely.', buttonLabel: 'Learn More', slug: '#' },
  { number: 3, icon: 'Package', title: 'Choosing Package Category', detail: 'Select the package category that fits your needs.', buttonLabel: 'Learn More', slug: '#' },
  { number: 4, icon: 'ShoppingCart', title: 'Purchasing a Package', detail: 'Complete your purchase and activate your package.', buttonLabel: 'Learn More', slug: '#' },
  { number: 5, icon: 'Fingerprint', title: 'Submitting Biometrics', detail: 'Provide your biometric details for added security.', buttonLabel: 'Learn More', slug: '#' },
  { number: 6, icon: 'HeartPulse', title: 'Health', detail: 'Access your health services and stay well.', buttonLabel: 'Learn More', slug: '#' },
];



// Flat list for search compatibility

const SECTION_OPTIONS = SECTION_CATALOG.flatMap((cat) => cat.items.map((i) => i.type));



type SectionItem = Omit<SharedPageSectionItem, 'data'> & { data?: Record<string, any> };

function PageBuilderContent() {

  const searchParams = useSearchParams();
  const embeddedBuilder = useContext(PageSectionBuilderContext);
  const embeddedSections = embeddedBuilder?.sections;
  const onEmbeddedSectionsChange = embeddedBuilder?.onChange;
  const embeddedMode = embeddedBuilder !== null;
  const guideEditorMode = usePathname().startsWith('/admin/guides/edit');
  const processingMode = searchParams.get('table') === 'visa_processing';

  const pageId = !embeddedMode && searchParams.get('id') ? Number(searchParams.get('id')) : null;



  const [bannerBgImage, setBannerBgImage] = useState<string>('');

  const [bannerPosition, setBannerPosition] = useState<string>('center center');

  const [bannerSize, setBannerSize] = useState<string>('cover');

  const [bannerTitle, setBannerTitle] = useState<string>('');

  const [bannerDescription, setBannerDescription] = useState<string>('');



  // Homepage Hero Banner Specific Fields

  const [heroEyebrow, setHeroEyebrow] = useState('Est. in UK 2001 · Licensed Pilgrimage Operator');

  const [quoteTitle, setQuoteTitle] = useState('Get a Free Quote');

  const [primaryBtnLabel, setPrimaryBtnLabel] = useState('View Umrah Packages →');

  const [primaryBtnLink, setPrimaryBtnLink] = useState('/umrah-packages');

  const [secondaryBtnLabel, setSecondaryBtnLabel] = useState('Speak With an Advisor');

  const [secondaryBtnLink, setSecondaryBtnLink] = useState('/contact');

  const [badge1Top, setBadge1Top] = useState('10k+');

  const [badge1Sub, setBadge1Sub] = useState('Pilgrims Guided');

  const [badge2Top, setBadge2Top] = useState('5★ Hotels');

  const [badge2Sub, setBadge2Sub] = useState('Every Package, Every Time');

  const [visaTitle, setVisaTitle] = useState('Umrah Visa');

  const [visaSubtitle, setVisaSubtitle] = useState('Fast & Hassle-Free Visa Processing');

  const [visaDocumentsLabel, setVisaDocumentsLabel] = useState('Required Documents');

  const [visaDocumentsLink, setVisaDocumentsLink] = useState('/saudi-visa');

  const [journeyTextTop, setJourneyTextTop] = useState('YOUR JOURNEY');

  const [journeyTextBottom, setJourneyTextBottom] = useState('BEGINS HERE');

  const [journeyIllustrationUrl, setJourneyIllustrationUrl] = useState('');

  const [visaIconUrl, setVisaIconUrl] = useState('');

  const [uploadingCardIndex, setUploadingCardIndex] = useState<number | null>(null);

  const [uploadingVisaIcon, setUploadingVisaIcon] = useState(false);

  const [uploadingJourneyIllustration, setUploadingJourneyIllustration] = useState(false);

  const [visaCards, setVisaCards] = useState<any[]>(DEFAULT_HOMEPAGE_VISA_CARDS);
  const [homepageSideBanners, setHomepageSideBanners] = useState(() => readHomepageSideBanners(DEFAULT_HOMEPAGE_SIDE_BANNERS));



  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);



  const [activeTab, setActiveTab] = useState<'sections' | 'richtext' | 'seo'>('sections');

  const [title, setTitle] = useState('');

  const [slug, setSlug] = useState('');

  const [status, setStatus] = useState<'published' | 'draft'>('published');

  const [showInMenu, setShowInMenu] = useState(!guideEditorMode);

  const [parentPage, setParentPage] = useState('');
  const [guideCategory, setGuideCategory] = useState<GuideCategory | ''>('');
  const [guideCardData, setGuideCardData] = useState({ number: 1, icon: 'FileText', detail: '', buttonLabel: 'Learn More' });
  const [guideOptions, setGuideOptions] = useState<any[]>([]);
  const [hajjGuideGridOptions, setHajjGuideGridOptions] = useState<HajjGuideGridItem[]>([]);
  const [hajjGuideGridError, setHajjGuideGridError] = useState('');
  useEffect(() => {
    getHajjGuideGridAdminItems().then(setHajjGuideGridOptions).catch((error: unknown) => {
      console.error('Failed to load Hajj guide grids', error);
      setHajjGuideGridError('Hajj Guide Grids unavailable. Check SQL migration or database.');
    });
  }, []);


  const [richText, setRichText] = useState('');

  const [metaTitle, setMetaTitle] = useState('');

  const [metaDescription, setMetaDescription] = useState('');

  const [seoSettings, setSeoSettings] = useState<SeoSettings>({});

  const [saudiVisaEyebrow, setSaudiVisaEyebrow] = useState('Saudi Visa Services');

  const [showInnerHeroSupport, setShowInnerHeroSupport] = useState(true);

  const [saudiVisaFeatures, setSaudiVisaFeatures] = useState([
    { icon: 'document', first: 'Clear', second: 'Guidance' },
    { icon: 'people', first: 'Expert', second: 'Support' },
    { icon: 'shield', first: 'Hassle-Free', second: 'Process' },
  ]);

  const [sections, setSections] = useState<SectionItem[]>(() => embeddedSections ? embeddedSections.map((section) => ({ ...section, data: section.data as Record<string, any> | undefined })) : []);
  const embeddedSectionsKey = embeddedMode ? JSON.stringify(embeddedSections) : '';
  const lastEmbeddedNotification = useRef('');

  useEffect(() => {
    if (!embeddedMode) return;
    const currentKey = JSON.stringify(sections);
    // The embedded blog layout is an external state source for this editor.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (currentKey !== embeddedSectionsKey) setSections((embeddedSections || []).map((section) => ({ ...section, data: section.data as Record<string, any> | undefined })));
    // Only react to parent-originated section changes here. Internal editor
    // changes are propagated by the following effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embeddedMode, embeddedSectionsKey]);

  useEffect(() => {
    if (!embeddedMode || !onEmbeddedSectionsChange) return;
    const key = JSON.stringify(sections);
    if (key === lastEmbeddedNotification.current) return;
    lastEmbeddedNotification.current = key;
    onEmbeddedSectionsChange(sections);
  }, [embeddedMode, onEmbeddedSectionsChange, sections]);

  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [sectionSearch, setSectionSearch] = useState('');

  const dropdownRef = useRef<HTMLDivElement>(null);
  // Existing Guides links use ?category=hajj|umrah; the Pages editor uses ?guideCategory=.
  // Support both so a newly created guide retains its category on first save.
  const guideCategoryParam = (searchParams.get('guideCategory') ||
    (guideEditorMode ? searchParams.get('category') : null)) as GuideCategory | null;

  useEffect(() => {
    if (guideCategoryParam === 'hajj' || guideCategoryParam === 'umrah') setGuideCategory(guideCategoryParam);
  }, [guideCategoryParam]);

  useEffect(() => {
    if (!guideCategory) {
      setGuideOptions([]);
      return;
    }
    getGuidesList(guideCategory, true).then(setGuideOptions).catch((error: unknown) => {
      console.error('Failed to load guide options:', error);
      setGuideOptions([]);
    });
  }, [guideCategory]);

  useEffect(() => {
    const categories = Array.from(new Set(
      sections.map((section) => section.type === 'Guide' ? section.data?.guideCategory : null).filter(Boolean)
    )) as GuideCategory[];
    if (categories.length === 0 || guideCategory) return;
    Promise.all(categories.map((category) => getGuidesList(category, true))).then((results) => {
      setGuideOptions(results.flat());
    }).catch((error) => console.error('Failed to load guide section options:', error));
  }, [sections, guideCategory]);



  const [hotelCategories, setHotelCategories] = useState<any[]>([]);
  const [directoryHotels, setDirectoryHotels] = useState<any[]>([]);
  const [hotelPickerSelection, setHotelPickerSelection] = useState<Record<string, string>>({});

  useEffect(() => {
    getHotelAdminData().then(({ categories, hotels }) => {
      setHotelCategories(categories);
      setDirectoryHotels(hotels);
    }).catch((error) => console.error('Failed to load hotel directory for page sections:', error));
  }, []);

  const [allPackages, setAllPackages] = useState<any[]>([]);
  const [soldOutDestinations, setSoldOutDestinations] = useState<any[]>([]);

  const [packageCategories, setPackageCategories] = useState<any[]>([]);

  const [selectedCategoryBySection, setSelectedCategoryBySection] = useState<Record<string, string>>({});

  const [draggedPackageIdx, setDraggedPackageIdx] = useState<number | null>(null);

  const [draggedBrochure, setDraggedBrochure] = useState<{ secId: string; index: number } | null>(null);



  useEffect(() => {

    getAllPackages().then(setAllPackages).catch(console.error);
    getDestinations(true).then(setSoldOutDestinations).catch(console.error);

    Promise.all([getPackageCategories('umrah'), getPackageCategories('hajj')])

      .then(([umrahCats, hajjCats]) => setPackageCategories([...(umrahCats || []), ...(hajjCats || [])]))

      .catch(console.error);

  }, []);



  useEffect(() => {

    function handleClickOutside(event: MouseEvent) {

      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {

        setDropdownOpen(false);

      }

    }

    if (dropdownOpen) {

      document.addEventListener('mousedown', handleClickOutside);

    }

    return () => {

      document.removeEventListener('mousedown', handleClickOutside);

    };

  }, [dropdownOpen]);



  const [saving, setSaving] = useState(false);

  const [message, setMessage] = useState<string | null>(null);

  const [activeDetailPopupModal, setActiveDetailPopupModal] = useState<{ secId: string; pIdx: number; pkg: any } | null>(null);



  const updateSectionField = (id: string, field: string, value: any) => {

    setSections((prevSections) =>

      prevSections.map((section) =>

        section.id === id ? { ...section, [field]: value } : section

      )

    );

  };



  const getFlightsOrDefault = (items: any) => {

    if (items && Array.isArray(items) && items.length > 0) return items;

    return [

      { code: "PIA", name: "Pakistan International Airlines", operatedBy: "Operated By PIA", originCode: "LHR", originCity: "London", destCode: "JED", destCity: "Jeddah", time: "14:20", price: "£ 1,250.00", seatsText: "Available Seats: Confirmed", seatsValue: "Confirmed (HK20)", badgeText: "1A/E", outbound: { date: "2026-08-01", dateEnd: "2026-08-02", first: { code: "MAN", city: "Manchester", time: "2:30 PM", flightNumber: "MS 782", className: "1A/E" }, via: { code: "CAI", city: "Cairo", arrivalTime: "9:40 PM", departureTime: "12:30 AM", flightNumber: "MS 782", className: "1A/E" }, second: { code: "JED", city: "Jeddah", time: "2:40 AM", flightNumber: "MS 663", className: "1A/E" }, layoverText: "Layover in Cairo", layoverDuration: "5h 00m" }, return: { date: "2026-08-14", first: { code: "MED", city: "Madinah", time: "5:20 AM", flightNumber: "MS 694", className: "1A/E" }, via: { code: "CAI", city: "Cairo", arrivalTime: "7:15 AM", departureTime: "10:05 AM", flightNumber: "MS 694", className: "1A/E" }, second: { code: "MAN", city: "Manchester", time: "1:30 PM", flightNumber: "MS 781", className: "1A/E" }, layoverText: "Layover in Cairo", layoverDuration: "2h 50m" } },

      { code: "PIA", name: "Pakistan International Airlines", operatedBy: "Operated By PIA", originCode: "LHR", originCity: "London", destCode: "JED", destCity: "Jeddah", time: "14:20", price: "£ 1,250.00" },

      { code: "PIA", name: "Pakistan International Airlines", operatedBy: "Operated By PIA", originCode: "LHR", originCity: "London", destCode: "JED", destCity: "Jeddah", time: "14:20", price: "£ 1,250.00" }

    ];

  };



  const updateSectionData = (id: string, key: string, value: any) => {

    setSections((prevSections) =>

      prevSections.map((section) => {

        if (section.id !== id) return section;

        return {

          ...section,

          data: {

            ...(section.data || {}),

            [key]: value,

          },

        };

      })

    );

  };

  const updateFlightField = (sectionId: string, flightIndex: number, path: string, value: string) => {
    const flights = [...getFlightsOrDefault(sections.find((section) => section.id === sectionId)?.data?.items)];
    const updatedFlight = { ...(flights[flightIndex] || {}) };
    const parts = path.split('.');
    let target = updatedFlight;
    parts.slice(0, -1).forEach((part) => {
      target[part] = { ...(target[part] || {}) };
      target = target[part];
    });
    target[parts[parts.length - 1]] = value;
    flights[flightIndex] = updatedFlight;
    updateSectionData(sectionId, 'items', flights);
  };

  const getFlightField = (flight: any, path: string) => path.split('.').reduce((value, part) => value?.[part], flight) || '';

  const toTimeInputValue = (value: string) => {
    if (!value) return '';
    if (/^\d{2}:\d{2}$/.test(value)) return value;
    const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return '';
    let hour = Number(match[1]);
    const minutes = match[2];
    const meridiem = match[3].toUpperCase();
    if (meridiem === 'AM' && hour === 12) hour = 0;
    if (meridiem === 'PM' && hour !== 12) hour += 12;
    return `${String(hour).padStart(2, '0')}:${minutes}`;
  };

  const timeOptions = Array.from({ length: 96 }, (_, index) => {
    const hour = Math.floor(index / 4);
    const minutes = (index % 4) * 15;
    const value = `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    const displayHour = hour % 12 || 12;
    return { value, label: `${displayHour}:${String(minutes).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}` };
  });

  const toDateInputValue = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : '';



  const moveSection = (index: number, direction: -1 | 1) => {

    setSections((prevSections) => {

      const targetIndex = index + direction;

      if (targetIndex < 0 || targetIndex >= prevSections.length) return prevSections;

      const updated = [...prevSections];

      [updated[index], updated[targetIndex]] = [updated[targetIndex], updated[index]];

      return updated;

    });

  };



  useEffect(() => {

    if (pageId) {

      (processingMode ? getVisaProcessingById(pageId) : getPageById(pageId)).then((p) => {

        if (p) {

          setTitle(p.title);

          setSlug(p.slug);

          setStatus(p.status as any);

          setShowInMenu(p.showInMenu);

          setParentPage(p.parentPage || '');
          setGuideCategory((p.guideCategory === 'hajj' || p.guideCategory === 'umrah') ? p.guideCategory : (guideCategoryParam || ''));
          try {
            const parsedGuideCard = p.guideCardData ? JSON.parse(p.guideCardData) : {};
            setGuideCardData({ number: parsedGuideCard.number || 1, icon: parsedGuideCard.icon || 'FileText', detail: parsedGuideCard.detail || '', buttonLabel: parsedGuideCard.buttonLabel || 'Learn More' });
          } catch {
            setGuideCardData({ number: 1, icon: 'FileText', detail: '', buttonLabel: 'Learn More' });
          }

          setRichText(p.richText || '');

          setMetaTitle(p.metaTitle || p.title);

          setMetaDescription(p.metaDescription || '');

          setBannerBgImage(p.bannerBgImage || '');

          setBannerPosition(p.bannerPosition || 'center center');

          setBannerSize(p.bannerSize || 'cover');

          setBannerTitle(p.bannerTitle ?? p.title ?? '');

          setBannerDescription(p.bannerDescription || '');



          if (p.seoSettings) {

            try {

              const parsed = typeof p.seoSettings === 'string' ? JSON.parse(p.seoSettings) : p.seoSettings;
              setSeoSettings(parsed);
              const savedHero = parsed?.innerHero || parsed?.saudiVisaHero;
              if (savedHero?.showSupport !== undefined) setShowInnerHeroSupport(savedHero.showSupport !== false);
              if (savedHero?.eyebrow !== undefined) setSaudiVisaEyebrow(savedHero.eyebrow);
              if (Array.isArray(savedHero?.features) && savedHero.features.length > 0) {
                setSaudiVisaFeatures(savedHero.features.slice(0, 3));
              }

            } catch (e) { }

          }



          if (p.sections) {

            try {

              const parsed = typeof p.sections === 'string' ? JSON.parse(p.sections) : p.sections;

              if (Array.isArray(parsed) && parsed.length > 0) {

                const loadedSections = [...parsed];
                const isSaudiVisaPage = p.slug === '/saudi-visa' || pageId === 5 || processingMode;
                if (isSaudiVisaPage) {
                  const combinedSection = loadedSections.find((section: any) => section.type === 'Umrah Visa Application');
                  if (combinedSection) {
                    const combinedIndex = loadedSections.indexOf(combinedSection);
                    loadedSections.splice(combinedIndex, 1,
                      { ...combinedSection, id: 'sv-requirements-1', type: 'Umrah Visa Requirements', title: 'Umrah Visa Requirements', data: combinedSection.data || {} },
                      { ...combinedSection, id: 'sv-order-form-1', type: 'Umrah Visa Order Form', title: 'Umrah Visa Order Form', data: combinedSection.data || {} },
                    );
                  } else {
                    if (!loadedSections.some((section: any) => section.type === 'Umrah Visa Requirements')) loadedSections.unshift({ id: 'sv-requirements-1', type: 'Umrah Visa Requirements', title: 'Umrah Visa Requirements', data: { title: 'Requirements for Umrah Visa Application' } });
                    if (!loadedSections.some((section: any) => section.type === 'Umrah Visa Order Form')) loadedSections.splice(1, 0, { id: 'sv-order-form-1', type: 'Umrah Visa Order Form', title: 'Umrah Visa Order Form', data: { formTitle: 'Umrah Visa Order Form', formDescription: 'Please fill in your information to order your Umrah Visa', formKey: 'umrahVisaOrder', submitLabel: 'Request Umrah Visa' } });
                    if (!loadedSections.some((section: any) => section.type === 'Umrah Visa Services Overview')) loadedSections.splice(2, 0, { id: 'sv-overview-1', type: 'Umrah Visa Services Overview', title: 'Umrah Visa Services Overview', data: {} });
                  }
                  if (!loadedSections.some((section: any) => section.type === 'Umrah Visa Services Overview')) {
                    loadedSections.splice(2, 0, { id: 'sv-overview-1', type: 'Umrah Visa Services Overview', title: 'Umrah Visa Services Overview', data: {} });
                  }
                  if (!loadedSections.some((section: any) => section.type === 'Umrah Visa Document Guide')) {
                    loadedSections.splice(2, 0, { id: 'sv-document-guide-1', type: 'Umrah Visa Document Guide', title: 'Document / Passport Correct Format', data: {} });
                  }
                }

                setSections(loadedSections.filter((section: any) => section.type !== 'Custom Layout Builder'));

                const heroSec = parsed.find((s: any) => s.type === 'Homepage Hero Banner' || s.type === 'Hero Slider');

                setHomepageSideBanners(readHomepageSideBanners(heroSec?.data));

                if (heroSec && heroSec.data) {

                  if (heroSec.data.heroEyebrow !== undefined) setHeroEyebrow(heroSec.data.heroEyebrow);

                  if (typeof heroSec.data.quoteTitle === 'string') setQuoteTitle(heroSec.data.quoteTitle);

                  if (heroSec.data.primaryBtnLabel !== undefined) setPrimaryBtnLabel(heroSec.data.primaryBtnLabel);

                  if (heroSec.data.primaryBtnLink !== undefined) setPrimaryBtnLink(heroSec.data.primaryBtnLink);

                  if (heroSec.data.secondaryBtnLabel !== undefined) setSecondaryBtnLabel(heroSec.data.secondaryBtnLabel);

                  if (heroSec.data.secondaryBtnLink !== undefined) setSecondaryBtnLink(heroSec.data.secondaryBtnLink);

                  if (heroSec.data.badge1Top !== undefined) setBadge1Top(heroSec.data.badge1Top);

                  if (heroSec.data.badge1Sub !== undefined) setBadge1Sub(heroSec.data.badge1Sub);

                  if (heroSec.data.badge2Top !== undefined) setBadge2Top(heroSec.data.badge2Top);

                  if (heroSec.data.badge2Sub !== undefined) setBadge2Sub(heroSec.data.badge2Sub);

                  if (heroSec.data.visaTitle !== undefined) setVisaTitle(heroSec.data.visaTitle);

                  if (heroSec.data.visaSubtitle !== undefined) setVisaSubtitle(heroSec.data.visaSubtitle);

                  if (heroSec.data.visaDocumentsLabel !== undefined) setVisaDocumentsLabel(heroSec.data.visaDocumentsLabel);

                  if (heroSec.data.visaDocumentsLink !== undefined) setVisaDocumentsLink(heroSec.data.visaDocumentsLink);

                  if (heroSec.data.journeyTextTop !== undefined) setJourneyTextTop(heroSec.data.journeyTextTop);

                  if (heroSec.data.journeyTextBottom !== undefined) setJourneyTextBottom(heroSec.data.journeyTextBottom);

                  if (heroSec.data.journeyIllustrationUrl !== undefined) setJourneyIllustrationUrl(heroSec.data.journeyIllustrationUrl);

                  if (heroSec.data.visaIconUrl !== undefined) setVisaIconUrl(heroSec.data.visaIconUrl);

                  if (Array.isArray(heroSec.data.visaCards) && heroSec.data.visaCards.length > 0) setVisaCards(heroSec.data.visaCards);

                }

              } else if (p.slug === '/destinations') {

                setSections([

                  {

                    id: 'destinations-grid-1',

                    type: 'Destinations Grid',

                    title: 'Destinations Grid',

                    data: { title: 'Destinations' },

                  },

                ]);

              } else if (p.slug === '/saudi-visa' || pageId === 5 || processingMode) {

                setSections([

                  {
                    id: 'sv-1',
                    type: 'Umrah Visa Requirements',
                    title: 'Umrah Visa Requirements',
                    data: {
                      title: 'Requirements for Umrah Visa Application',
                    }
                  },
                  {
                    id: 'sv-2',
                    type: 'Umrah Visa Order Form',
                    title: 'Umrah Visa Order Form',
                    data: {
                      formTitle: 'Umrah Visa Order Form',
                      formDescription: 'Please fill in your information to order your Umrah Visa',
                      formKey: 'umrahVisaOrder',
                      submitLabel: 'Request Umrah Visa',
                      formFields: DEFAULT_UMRAH_VISA_FORM_FIELDS,
                    }
                  },
                  {
                    id: 'sv-overview-1',
                    type: 'Umrah Visa Services Overview',
                    title: 'Umrah Visa Services Overview',
                    data: {},
                  },
                  {
                    id: 'sv-document-guide-1',
                    type: 'Umrah Visa Document Guide',
                    title: 'Document / Passport Correct Format',
                    data: {},
                  }

                ]);

              } else if ((p.slug === '/airlines' || p.slug === '/flights') || pageId === 6) {

                setSections([

                  {

                    id: 'air-1',

                    type: 'Available Flights Grid',

                    title: 'Available Flights Grid',

                    data: {

                      eyebrow: 'AVAILABLE FLIGHTS',

                      title: 'BEST FARES, LIMITED AVAILABILITY FROM LONDON'

                    }

                  },

                  {

                    id: 'air-2',

                    type: 'Airlines',

                    title: 'Airlines We Sourced Deals From',

                    data: {

                      eyebrow: 'OUR TRUSTED PARTNERS',

                      title: 'Airlines We Sourced Deals From'

                    }

                  },

                  {

                    id: 'air-3',

                    type: 'Flight Assistance CTA',

                    title: 'Flight Booking Assistance CTA',

                    data: {

                      eyebrow: 'NEED ASSISTANCE',

                      title: 'Need Flight Booking Assistance?',

                      description: 'Speak directly with our ticketing specialists to get custom quotes, group flight discounts, and immediate confirmations.',

                      btnLabel: 'Contact Flight Desk',

                      btnLink: '/contact'

                    }

                  }

                ]);

              } else if (p.slug === '/contact' || pageId === 7) {

                setSections([

                  {

                    id: 'cnt-1',

                    type: 'Contact Info Cards',

                    title: 'Contact Info & Office Locations',

                    data: {

                      headAddress: '1325 Eglinton Ave E Suite Number 218, Mississauga, ON L4W 4L9, UK',

                      branchAddress: '22 Ontario St S, Milton, ON L9T 2M6, UK',

                      phone1: '+44 795 7197 390',

                      phone2: '+44 177 2252 996',

                      phone3: '+44 177 2252 996',

                      email: 'saudivisa@britishhajjtravel.com'

                    }

                  },

                  {

                    id: 'cnt-2',

                    type: 'Contact',

                    title: 'Interactive Contact',

                    data: {

                      title: 'Drop Us A Message',

                      subtitle: "Fill out the form below and we'll get back to you shortly."

                    }

                  },

                  {

                    id: 'cnt-3',

                    type: 'Contact Maps',

                    title: 'Dual Office Google Maps',

                    data: {

                      headMapUrl: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2888.1637775952674!2d-79.62528662340336!3d43.63487945347209!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x882b3897316b3bdb%3A0xc6758691a49d5a8e!2sKing%20Travel%20Can%20Ltd%20-%20Mississauga!5e0!3m2!1sen!2sca!4v1710000000000!5m2!1sen!2sca',

                      branchMapUrl: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2893.6521568283307!2d-79.87981462340915!3d43.5177187791263!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x882b6fa0d880eae9%3A0xc57548acb421436c!2s22%20Ontario%20St%20S%2C%20Milton%2C%20ON%20L9T%202M6%2C%20UK!5e0!3m2!1sen!2sca!4v1710000000001!5m2!1sen!2sca'

                    }

                  }

                ]);

              } else if (p.slug === '/about-umrah' || pageId === 2) {

                setSections([

                  { id: '1', type: 'Stats Grid', title: 'Stats Grid' },

                  {

                    id: '2',

                    type: 'Intro',

                    title: 'Intro (About British Haj Travel)',

                    data: {

                      eyebrow: 'ABOUT',

                      title: 'British Haj Travel',

                      description: "For over 20 years, British Haj Travel has been a trusted travel agency in UK, offering Hajj and Umrah services, airline ticketing, and visa processing with unmatched expertise. We are UK's No. 1 authorized PIA seller agency and an official agent licensed by the Ministry of Hajj & Umrah, IATA, TICO, OCTA, and ASTA."

                    }

                  },

                  {

                    id: '3',

                    type: 'Image+Text',

                    title: 'Why Choose Us',

                    data: {

                      eyebrow: 'WHY CHOOSE US',

                      title: 'Your Trusted Partner for Pilgrimage & Global Travel',

                      description: "Serving Ontario travelers for years, British Haj Travel LTD is certified by IATA, ACTA, TICO, ASTA, ATAC, and the Saudi Ministry of Hajj & Umrah. We've arranged thousands of successful journeys with fast response times and secure ID checks for every booking.",

                      image: "https://images.unsplash.com/photo-1542856391-010fb87dcfed?auto=format&fit=crop&w=800&q=80"

                    }

                  },

                  {

                    id: '4',

                    type: 'Services Grid',

                    title: 'Our Premium Travel Services',

                    data: {

                      eyebrow: 'WHAT WE PROVIDE',

                      title: 'Our Premium Travel Services'

                    }

                  },

                  {

                    id: '5',

                    type: 'Airlines',

                    title: 'Our Trusted Partners (Airlines)',

                    data: {

                      eyebrow: 'OUR TRUSTED PARTNERS',

                      title: 'Airlines we work with'

                    }

                  },

                ]);

              }

            } catch (e) {

              setSections([]);

            }

          } else if (p.slug === '/about-umrah' || pageId === 2) {

            setSections([

              { id: '1', type: 'Stats Grid', title: 'Stats Grid' },

              {

                id: '2',

                type: 'Intro',

                title: 'Intro (About British Haj Travel)',

                data: {

                  eyebrow: 'ABOUT',

                  title: 'British Haj Travel',

                  description: "For over 20 years, British Haj Travel has been a trusted travel agency in UK, offering Hajj and Umrah services, airline ticketing, and visa processing with unmatched expertise."

                }

              },

              {

                id: '3',

                type: 'Image+Text',

                title: 'Why Choose Us',

                data: {

                  eyebrow: 'WHY CHOOSE US',

                  title: 'Your Trusted Partner for Pilgrimage & Global Travel',

                  description: "Serving Ontario travelers for years, British Haj Travel LTD is certified by IATA, ACTA, TICO, ASTA, ATAC, and the Saudi Ministry of Hajj & Umrah.",

                  image: "https://images.unsplash.com/photo-1542856391-010fb87dcfed?auto=format&fit=crop&w=800&q=80"

                }

              },

              {

                id: '4',

                type: 'Services Grid',

                title: 'Our Premium Travel Services',

                data: {

                  eyebrow: 'WHAT WE PROVIDE',

                  title: 'Our Premium Travel Services'

                }

              },

              {

                id: '5',

                type: 'Airlines',

                title: 'Our Trusted Partners (Airlines)',

                data: {

                  eyebrow: 'OUR TRUSTED PARTNERS',

                  title: 'Airlines we work with'

                }

              },

            ]);

          }

        }

      });

    } else {

      setTitle('New Custom Page');

      setSlug('/new-page');

    }

  }, [pageId, processingMode]);



  const addSection = (type: string) => {

    let defaultData: Record<string, any> = {

      eyebrow: type.toUpperCase(),

      title: `Heading for ${type}`,

      description: 'Add section content description here...',

    };



    if (type === 'Banner Logo') {
      defaultData = {
        image: '',
        alt: '',
      };
    } else if (type === 'Video Grid') {
      defaultData = {
        subheading: 'Luxury Hajj Videos',
        title: 'Hajj Packages 2027',
        videos: [],
      };
    } else if (type === 'Featured Travel Experiences') {
      // Store the default copy in the section JSON, rather than hard-coding it on the frontend.
      defaultData = JSON.parse(JSON.stringify(DEFAULT_FEATURED_TRAVEL_SECTION));
    } else if (type === 'Makkah Hotels Directory' || type === 'Madinah Hotels Directory') {
      defaultData = {
        title: type === 'Makkah Hotels Directory' ? 'Hotels in Makkah' : 'Hotels in Madina',
        categoryId: 0,
        hotelIds: [],
      };
    } else if (['Package Detail Blocks', 'Package Flight Details', 'Package Hotel Details', 'Package Occupancy Prices', 'Package Inclusions', 'Package Detail Gallery'].includes(type)) {
      const all = type === 'Package Detail Blocks';
      defaultData = {
        eyebrow: 'PACKAGE DETAILS', title: '', packageId: 0,
        showFlight: all || type === 'Package Flight Details',
        showHotels: all || type === 'Package Hotel Details',
        showPrices: all || type === 'Package Occupancy Prices',
        showInclusions: all || type === 'Package Inclusions',
        showGallery: all || type === 'Package Detail Gallery',
        showOverview: all,
      };
    } else if (type === 'Umrah Packages') {

      defaultData = {

        eyebrow: 'EXCLUSIVE UPCOMING',

        title: 'Umrah Packages from UK',

        subtext: 'Departures from £ 2,595 per person. Availability and accommodations are confirmed with every booking — contact us before reserving.',

        btnText: 'SEE ALL PACKAGES →',

        btnLink: '/umrah-packages',

      };

    } else if (type === 'Sold Out Hajj Packages' || type === 'Sold Out Umrah Packages') {
      const hajj = type === 'Sold Out Hajj Packages';
      defaultData = {
        eyebrow: 'LUXURY PACKAGES',
        title: hajj ? 'Hajj Packages Officially Sold Out' : 'Umrah Packages Officially Sold Out',
        description: '',
        badgeImage: '',
      };
    } else if (type === 'Sold Out Packages') {
      defaultData = {
        eyebrow: 'SOLD OUT PACKAGES', title: 'Packages Officially<br />Sold Out',
        description: '', packageType: 'all', packageIds: [],
      };
    } else if (type === 'Travel Services') {

      defaultData = {

        eyebrow: 'Travel Services',

        title: 'Select your preferred travel service',

        items: [

          { icon: 'Star', title: 'Umrah Packages', description: 'Flexible departures with flights, stays, & guidance included.', link: '/umrah-packages' },

          { icon: 'Briefcase', title: 'Hajj Packages', description: 'Fully accredited pilgrimage packages, curated end to end.', link: '/hajj-packages' },

          { icon: 'ArrowLeftRight', title: 'Airline Tickets', description: 'Best-fare flights sourced from every route into Jeddah.', link: '/flights' },

          { icon: 'CreditCard', title: 'Saudi Visa Services', description: 'Full visa processing, handled and confirmed before departure.', link: '/saudi-visa' },

          { icon: 'Home', title: 'Hotel Booking', description: '5-star stays within walking distance of the Haram.', link: '/contact' },

          { icon: 'Globe', title: 'Global Flight Reservations', description: 'Worldwide reliable flight bookings for any itinerary.', link: '/flights' },

          { icon: 'FileText', title: 'Travel Documentation', description: 'Guidance on every document your journey requires.', link: '/contact' },

          { icon: 'User', title: 'Group & Private Tours', description: 'Private, guided, and fully customizable itineraries.', link: '/contact' },

        ],

      };

    } else if (type === 'What We Provide') {

      defaultData = {

        eyebrow: 'WHAT WE PROVIDE',

        title: 'Lowest fares, exclusive travel deals, real trust',

        description: 'Join thousands of pilgrims who have trusted us for a safe, comfortable and spiritually enriching Hajj & Umrah experience. We take care of every detail, so you can focus on what truly matters.',

        image: 'https://images.unsplash.com/photo-1565552645632-d725f8bfc19a?auto=format&fit=crop&w=800&q=80',

        backgroundImage: '/images/spiritual-journey-bg.webp',

        badgeTitle: 'A journey of faith',

        badgeSubtitle: 'A lifetime of memories',

        videoUrl: '',

        videoPoster: '',

        videoFit: 'cover',

        decorativeText: 'Travel with\nPurpose',

        items: [

          { num: '01', title: 'Trusted Travel Partner', description: 'Years of experience in Hajj & Umrah travel', icon: 'plane' },

          { num: '02', title: 'Complete Travel Support', description: 'Flights, hotels, visas and ground transport', icon: 'users' },

          { num: '03', title: 'A Journey of Peace', description: 'Comfort, care and spiritual guidance at every step', icon: 'shield' },

        ],

      };

    } else if (type === 'Latest Blogs Grid' || type === 'Blog Posts Carousel') {

      defaultData = {

        eyebrow: 'LATEST NEWS & GUIDES',

        title: 'Articles, Tips & Spiritual Insights',

        limit: 6,

        showExcerpt: true,

        showDate: true,

      };

    } else if (type === 'Testimonials') {

      defaultData = {

        eyebrow: 'HAPPY PILGRIMS',

        title: 'What our clients say',

        reviewCount: '942',

        reviewLink: 'https://maps.app.goo.gl/1BRUoBxtt4wWw58t6',

        ctaLabel: 'Write A Review',

        apiKey: '',

        placeId: '',

        items: [

          { id: 1, name: "tamim rahimi", time: "3 months ago", avatar: "/img/tamim.png", text: "I’m a man of few words. It was an amazing experience with the Umrah package in March 2026. Everything went as expected, with no surprises. There will be a huge list if I name everyone, so a big thanks to everyone. JazakAllah khair!" },

          { id: 2, name: "Hiba M", time: "3 months ago", avatar: "/img/h.png", text: "My daughter and I just came back from a twelve day Umrah trip organized by British Haj Travel. The trip was well planned and structured. We were very fortunate to have Imam Ismail Fetic as our guide who provided a wealth of knowledge and insights. The accomodation and the food were really nice. I highly recommend booking with British Haj Travel." },

          { id: 3, name: "Yusra Khan", time: "3 months ago", avatar: "/img/y.png", text: "It was a very nice experience going with British Haj Travel, imam Ismail Fetic was extremely helpful answering all of our questions and giving us lectures/stories about all the places we were going to. Would highly recommend this agency for Umrah." },

          { id: 4, name: "Zeba H", time: "3 months ago", avatar: "/img/z.png", text: "We recently traveled with British Haj Travels. Allhamdolilah it was amazing. No complains. They kept all the promises that were made to us. The 3 meals that were provided to us everyday were amazing. Our Imam Ismail Fetic and Br Irfan were amazing. Always available if help needed. Over all great group of people. Inshallah will travel with them again." },

          { id: 5, name: "Musaibah Doola", time: "3 months ago", avatar: "/img/m.png", text: "I recently booked my Umrah with British Haj Travels. It was an amazing experience. Starting with the price of the package it was very reasonable. They gave the best accommodations and food at both locations. Best was meeting with very good knowledgeable Imams and guided. Everything went well." }

        ]

      };

    } else if (type === 'Hajj Services Grid') {

      defaultData = {

        eyebrow: 'WHAT IS INCLUDED',

        title: 'Hajj 2027 Services',

        subtitle: 'From Departure to Return, We Take Care of Every Detail of Your Hajj.',

        items: [

          { icon: 'Users', title: 'Pre-Hajj Meet up', description: 'Get to know each other and held a meeting with all Hajjis' },

          { icon: 'Handshake', title: 'Meet & Assist', description: 'A dedicated team to assist and guide' },

          { icon: 'Utensils', title: 'Buffet Meals', description: 'Segregated full board buffet food' },

          { icon: 'IdCard', title: 'Visa Acquisition', description: 'We facilitate with visa documentation and services' },

          { icon: 'Bus', title: 'Luxury Transportation', description: 'We offer luxury busses and private vehicle' },

          { icon: 'Building2', title: '5 Star Accommodation', description: 'Get a comfort living 5 star hotel facility' },

          { icon: 'BedDouble', title: 'Sofa Mattress in Mina', description: 'Premium quality sofas and mattress' },

          { icon: 'BookOpen', title: 'Guide & Scholar', description: '3 to 4 training sessions with renowned scholars' },

        ],

      };

    } else if (type === 'Plan Your Own Package Form') {
      defaultData = { title: 'Plan your own Package', buttonText: 'SEND', dayOptions: '7, 10, 14, 21, 28', maxWidth: '1400px' };
    } else if (type === 'Flight Enquiry Form') {
      defaultData = { title: 'Flight Enquiry', buttonText: 'Submit', flightOptions: 'Return Flight\nOne Way\nFlexible', maxWidth: '1400px' };
    } else if (type === 'Umrah Enquiry 2026-27 Form') {

      defaultData = { title: 'Umrah Enquiry 2026-27' };

    } else if (type === 'Hajj 2027 Registration Form') {

      defaultData = { title: 'Register for Hajj 2027', branded: false };

    } else if (type === 'YOSR Al Mashaer Hajj Form') {

      defaultData = { title: 'Register for Hajj 2027', branded: true };

    } else if (type === 'Banner 4 Grids') {

      defaultData = {

        placement: 'auto',

        items: [

          { icon: 'Shield', title: 'ATOL PROTECTED' },

          { icon: 'Building', title: 'SAUDI MINISTRY APPROVED' },

          { icon: 'Plane', title: 'IATA ACCREDITED' },

          { icon: 'Award', title: 'ABTA BONDED' },

        ],

      };

    } else if (type === 'Package Brochure') {

      defaultData = {

        eyebrow: 'Hajj Packages',

        title: 'EXPLORE OUR LUXURY HAJJ DEALS',

        description: '',

        images: [],

      };

    } else if (type === 'Gallery') {

      defaultData = {

        eyebrow: 'GALLERY',

        title: 'Highlights from British Haj Travel',

        description: '',

        images: [],

        videos: [],

      };

    } else if (type === 'Pilgrimage Offers & Quick Links') {
      defaultData = { ...PILGRIMAGE_OFFERS_DEFAULTS, features: [...PILGRIMAGE_OFFERS_DEFAULTS.features] };
    } else if (type === 'Elegant Text Content') {
      defaultData = {
        eyebrow: '',
        title: '',
        content: '',
        image: '',
        imageAlt: '',
        buttonText: '',
        buttonUrl: '',
      };
    } else if (type === 'Elegant Video Section') {
      defaultData = {
        eyebrow: '',
        title: '',
        highlight: '',
        author: '',
        paragraphOne: '',
        paragraphTwo: '',
        content: '',
        videoUrl: '',
        youtubeUrl: '',
        videoPoster: '',
        videoFit: 'cover',
        videoPosition: 'center',
        buttonText: '',
        buttonUrl: '',
      };
    } else if (type === 'Text Block (Rich Text)' || type === 'Packages Content (Rich Text)') {

      defaultData = {

        content: '<p>Start writing your content here...</p>',

      };

    } else if (type === 'HTML Widget') {

      defaultData = {

        label: '',

        html: '',

        container: 'contained',

        paddingY: 'none',

        bgMain: '#ffffff',

        bgInside: '#ffffff',

      };

    } else if (type === 'PDF Embed Preview') {

      defaultData = {

        subheading: '',

        title: '',

        alignment: 'left',

        sourceType: 'media',

        mediaUrl: '',

        mediaName: '',

        externalUrl: '',

        heightPx: 700,

        container: 'contained',

      };

    } else if (type === 'ProcessStepsSection' || type === 'Visa Process Steps' || type === '3 Easy Steps') {
      defaultData = {
        eyebrow: 'IN 3 EASY STEPS',
        title: 'Get Your Saudi Visa',
        description: 'Our Saudi visa services cover everything from application to approval. With expert guidance and fast processing, we make the process simple and stress-free.',
        backgroundImage: '',
        steps: [
          { number: 1, title: 'Apply & Share Your Details', description: 'Fill out our quick application form and share your travel details.' },
          { number: 2, title: 'Submit Required Documents', description: 'Provide the necessary documents such as your passport and photos.' },
          { number: 3, title: 'Sit Back & Get Your Visa', description: 'We handle the complete visa processing on your behalf.' },
        ],
      };
    } else if (type === 'UK-GLOBAL HAJJ GUIDE 2027') {
      defaultData = {
        title: 'UK-GLOBAL HAJJ GUIDE 2027',
        selectedGridIds: [], // Empty means show none, never silently show all.
      };
    } else if (type === 'Guide') {

      defaultData = {

        buttonLabel: 'Learn More',

        steps: DEFAULT_GUIDE_STEPS,

      };

    } else if (type === 'FAQ') {

      defaultData = {

        eyebrow: 'FREQUENTLY ASKED QUESTIONS',

        title: 'Hajj Packages 2027 Registration via Nusuk: FAQs',

        description: 'Everything you need to know about booking your Hajj packages for 2027 through the official Saudi Nusuk platform.',

        items: [

          {

            question: 'How do I book Hajj Packages for 2027 via the Nusuk platform?',

            answer: 'Step-by-step process for Hajj packages:\n\n1. Visit nusuk.sa and create your account\n2. Complete your profile with passport details and UK residency proof\n3. Select “Hajj 2027” and browse authorised Hajj packages\n4. Choose your preferred Hajj package\n5. Complete payment via the secure Nusuk gateway\n6. Receive your Hajj permit and visa documentation\n\nPro Tip: British Haj Travel provides free guidance through each step for your Hajj packages. Contact us before registering to ensure you select the best package for your needs.'

          },

          {

            question: 'What documents do I need for Hajj Packages registration on Nusuk?',

            answer: 'Add the required passport, residency, and vaccination details for your pilgrims here.'

          }

        ]

      };

    } else if (type === 'Stats Grid') {

      defaultData = {

        items: [

          { value: '25+', label: 'Years Serving UK' },

          { value: '10k+', label: 'Pilgrims Guided' },

          { value: '5★', label: 'Hotels, Every Package' },

        ]

      };

    } else if (type === 'Intro') {

      defaultData = {

        eyebrow: 'ABOUT',

        title: 'British Haj Travel',

        description: "For over 20 years, British Haj Travel has been a trusted travel agency in UK..."

      };

    } else if (type === 'Who We Are') {

      defaultData = {

        eyebrow: 'ABOUT British Haj Travel LTD',

        title: 'We provide and offer Hajj & Umrah packages from the UK',

        description1: 'British Haj Travel Ltd is a trusted, family-run travel organisation from the UK. We provide fully ATOL protected Hajj and Umrah packages with a focus on care, comfort and spiritual fulfilment.',

        image: '/uploads/sections/hajj_1.jpg',

        backgroundImage: '/upload/sections/who-we-are-bg.webp',

        featuresTitle: 'Why Choose British Haj Travel LTD?',

        items: [

          { value: '25+', label: 'Years of Service' },

          { value: '10K+', label: 'Happy Pilgrims' },

          { value: '5★', label: 'Service Rating' },

          { value: '24/7', label: 'Customer Support' },

        ],

        features: [

          { title: 'Fully ATOL Protected', description: 'Your financial security is our priority', icon: 'shield' },

          { title: 'Islamic Guidance', description: 'With authentic scholarly support', icon: 'book' },

          { title: 'UK Based & Trusted', description: 'A family-run travel company', icon: 'building' },

          { title: 'Group & Family Packages', description: 'Special arrangements for families', icon: 'users' },

        ],

      };

    } else if (type === 'Image+Text') {

      defaultData = {

        eyebrow: 'WHY CHOOSE US',

        title: 'Your Trusted Partner for Pilgrimage & Global Travel',

        description: "Serving Ontario travelers for years...",

        subheading: '',

        features: ['Lowest Fares', 'Special Deals', 'Trusted & Certified'],

        image: "https://images.unsplash.com/photo-1542856391-010fb87dcfed?auto=format&fit=crop&w=800&q=80"

      };

    } else if (type === 'Services Grid') {

      defaultData = {

        eyebrow: 'WHAT WE PROVIDE',

        title: 'Our Premium Travel Services',

        items: [

          { icon: 'Star', title: 'Umrah Packages', subtitle: 'Flexible departures', description: 'With flights, stays, & guidance included.' },

        ]

      };

    } else if (type === 'Accreditations Bar') {

      defaultData = {

        items: [

          { title: 'IATA', icon: '/img/iata.png', iconType: 'image' },

          { title: 'TICO', icon: '/img/tico.png', iconType: 'image' }

        ]

      };

    } else if (type === 'Umrah Packages Grid') {

      defaultData = {

        items: []

      };

    } else if (type === 'Travel Organization') {

      defaultData = {

        eyebrow: 'LICENSED & ACCREDITED',

        title: 'Trusted Travel Organizations',

        speedMs: 30000,

        direction: 'left',

        logos: [

          { src: '/img/air/saudia.png', alt: 'Organization' },

        ],

        viewAllLabel: 'View All Organizations',

        viewAllSlug: '',

      };

    } else if (type === 'Hotels') {

      defaultData = {

        eyebrow: 'HOTEL PARTNERS',

        title: 'Our Recommended Hotels',

        speedMs: 30000,

        direction: 'left',

        logos: [],

        viewAllLabel: 'View All Hotels',

        viewAllSlug: '/hotels',

      };

    } else if (type === 'Airlines & Hotels') {

      defaultData = {

        airlineEyebrow: 'OUR TRUSTED PARTNERS',

        airlineTitle: 'Airlines We Sourced Deals From',

        airlineSpeedMs: 30000,

        airlineDirection: 'left',

        airlineLogos: [
          { src: '/img/a-1.png', alt: 'Saudia' },
        ],

        airlineViewAllLabel: 'View All Flights',

        airlineViewAllSlug: '/flights',

        hotelEyebrow: 'HOTEL PARTNERS',

        hotelTitle: 'Our Recommended Hotels',

        hotelSpeedMs: 30000,

        hotelDirection: 'left',

        hotelLogos: [],

        hotelViewAllLabel: 'View All Hotels',

        hotelViewAllSlug: '/hotels',

      };

    } else if (type === 'Airlines') {

      defaultData = {

        eyebrow: 'OUR TRUSTED PARTNERS',

        title: 'Airlines We Sourced Deals From',

        speedMs: 30000,

        direction: 'left',

        logos: [

          { src: '/img/air/saudia.png', alt: 'Saudia' },

        ],

        viewAllLabel: 'View All Airlines',

        viewAllSlug: '/flights',

      };

    } else if (type === 'Available Flights Grid') {

      defaultData = {

        eyebrow: 'AVAILABLE FLIGHTS',

        title: 'BEST FARES, LIMITED AVAILABILITY',

        items: []

      };

    } else if (type === 'Flight & Accommodation') {

      defaultData = {
        flight: { title: 'Flight Details', subtitle: 'Custom Flights', airline: 'Custom Airline', departure: 'May 21st 2026', returnDate: 'May 21st 2026', duration: '14 Days / 13 Nights' },
        accommodation: { title: 'Accommodation', subtitle: 'Hotels & Transportation', makkah: 'Pullman Zamzam Makkah', madinah: 'Pullman Zamzam Madina', transport: 'High Speed Train', transportSubtitle: 'Madinah to Makkah', tentLocation: 'Maqtar Al Kabsh / Al Muaisam' },
        flightIcon: 'Plane',
        accommodationIcon: 'Building2',
      };

    } else if (type === 'Available Seats') {

      defaultData = {
        eyebrow: 'AVAILABLE SEATS',
        title: 'UMRAH ALLOCATION SEATS 2025 - 2026',
        subtitle: 'On First come first serve basis HURRY as LIMITED STOCK',
        items: []
      };

    } else if (type === 'Flight Assistance CTA') {

      defaultData = {

        title: 'Need Flight Booking Assistance?',

        description: 'Speak directly with our ticketing specialists...',

        btnLabel: 'Contact Flight Desk',

        btnLink: '/contact'

      };

    } else if (type === 'Contact Info Cards') {

      defaultData = {

        card1Title: 'Head Office', headAddress: '', branchAddress: '',

        card2Title: 'Phones', phone1: '', phone2: '', phone3: '',

        card3Title: 'Email & Socials', email: '', facebookUrl: '', instagramUrl: '', linkedinUrl: '', tiktokUrl: ''

      };

    } else if (type === 'Contact') {

      defaultData = {

        title: 'Drop Us A Message',

        subtitle: "Fill out the form below and we'll get back to you shortly.",

        enabled: true,

        successMessage: 'Thank you! Your message has been received.'

      };

    } else if (type === 'Contact Maps') {

      defaultData = {

        headTitle: 'Head Office Map', headAddress: '', headMapUrl: '',

        branchTitle: 'Branch Office Map', branchAddress: '', branchMapUrl: ''

      };

    } else if (type === 'Hajj Packages') {

      defaultData = {

        eyebrow: 'Luxury Hajj Packages',

        title: 'Hajj Packages 2027',

        description: 'Luxury Hajj 2027 Packages with 5-Star Hotels...',

        items: []

      };

    } else if (type === 'Visa Solutions') {

      defaultData = {

        eyebrow: 'EXPLORE OUR',

        title: 'Saudi Visa Solutions',

        items: [

          { title: "Tourist Visa", description: "Only passport required. Explore the beauty and culture of Saudi Arabia effortlessly.", image: "/img/saudi-visa-1.webp" },

          { title: "Umrah Visa", description: "Requires passport and PR Card or other proof of residence. Start your spiritual journey with official Umrah visa services.", image: "/img/saudi-visa-2.webp" },

          { title: "Family Visit Visa", description: "Complete list of requirements sent via email. Reunite with your loved ones quickly and securely.", image: "/img/saudi-visa-3.jpg" },

          { title: "Resident Iqama Visa", description: "Get all the requirements sent to your inbox. Simplify your residency process with expert guidance.", image: "/img/saudi-visa-4.webp" },

          { title: "Business Visit Visa", description: "We'll email the full details you need. Expand your business horizons with an authorized visa service.", image: "/img/saudi-visa-5.webp" },

          { title: "Work Visa", description: "Contact us for detailed requirements via email. Begin your career in Saudi Arabia with professional assistance.", image: "/img/saudi-visa-6.jpg" },

          { title: "Personal Visit Visa", description: "Get in touch with us today to get the detailed requirements and fast-track your Saudi personal visit visa with our professional guidance.", image: "/img/riyadh.jpg" },

        ]

      };

    } else if (type === 'Umrah Visa Requirements') {
      defaultData = { title: 'Requirements for Umrah Visa Application', subtitle: 'Please make sure you have the following documents and information ready:', requirements: DEFAULT_UMRAH_VISA_REQUIREMENTS, importantNotes: [] };
    } else if (type === 'Umrah Visa Order Form') {
      defaultData = { formKey: 'umrahVisaOrder', formTitle: 'Umrah Visa Order Form', formDescription: 'Please fill in your information to order your Umrah Visa', formFields: DEFAULT_UMRAH_VISA_FORM_FIELDS, submitLabel: 'Request Umrah Visa' };
    } else if (type === 'Umrah Visa Services Overview') {
      defaultData = { title: 'British Haj Travel Limited – Umrah Visa Services', subtitle: 'Approved by Ministry of Hajj / Umrah | Saudi Arabia Visa Services Overview', image: '/img/saudi-visa-2.webp', rows: [] };
    } else if (type === 'Umrah Visa Document Guide') {
      defaultData = { title: 'Document / Passport <span>Correct Format</span>', subtitle: 'Please check the examples below to make sure your document is clear and complete.', cards: [] };

    } else if (type === 'Certifications Flip Cards') {

      defaultData = {

        eyebrow: 'WHY THEY MATTER',

        title: 'OUR CERTIFICATIONS',

        items: [

          { logo: '/img/tico.svg', title: 'TICO', description: 'TICO regulates travel agencies in Ontario, protecting consumer prepaid funds and ensuring compliance with strict British travel industry regulations.' },

          { logo: '/img/iata.svg', title: 'IATA', description: 'Being an IATA accredited agency allows us to work directly with airlines, offering competitive airfares, seamless ticketing, and exclusive deals.' },

          { logo: '/img/acta.svg', title: 'ACTA', description: 'ACTA membership advocates for ethical travel practices and professional excellence across the British travel industry.' },

          { logo: '/img/asta.svg', title: 'ASTA', description: 'ASTA certification connects us with global travel standards and verified international destination management networks.' },

          { logo: '/img/atac.svg', title: 'ATAC', description: 'ATAC represents air transport excellence and safe aviation ticketing protocols across UK.' },

          { logo: '', title: 'Saudi Ministry of Foreign Affairs', description: 'Official Saudi Ministry authorization for processing Umrah, Hajj, business, and tourist visas directly from UK.' }

        ]

      };

    }

    const newSec: SectionItem = {

      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,

      type,

      title: `${type}`,

      data: defaultData,

    };

    setSections((prevSections) => [...prevSections, newSec]);

    setEditingSectionId(newSec.id);

    setDropdownOpen(false);

  };



  const [confirmConfig, setConfirmConfig] = useState<ConfirmModalConfig | null>(null);

  const [seoModalOpen, setSeoModalOpen] = useState(false);



  const removeSection = (id: string, title?: string) => {

    if (embeddedMode) {
      setSections((prevSections) => prevSections.filter((section) => section.id !== id));
      return;
    }

    setConfirmConfig({

      icon: <Trash2 className="w-3 h-3 text-red" />,

      title: '',

      message: `Are you sure you want to remove the section "${title || 'Untitled Section'}" from this page layout?`,

      confirmText: 'Remove',

      cancelText: 'Cancel',

      variant: 'danger',

      onConfirm: () => {

        setSections((prevSections) => prevSections.filter((section) => section.id !== id));

      },

    });

  };



  const handleSave = async (draft = false) => {
    if (guideEditorMode && (!title.trim() || !slug.trim() || slug.trim() === '/' || !guideCategory)) {
      setMessage('❌ Enter a guide title, a unique page slug, and select Hajj or Umrah.');
      return;
    }

    setConfirmConfig({

      icon: '💾',

      title: draft ? 'Save Draft' : guideEditorMode ? 'Update Guide' : 'Update Page',

      message: draft ? `Would you like to save this ${guideEditorMode ? 'guide' : 'page'} as a draft?` : 'Would you like to publish and apply these changes to the live website?',

      confirmText: draft ? 'Save Draft' : guideEditorMode ? 'Update Guide' : 'Update Page',

      cancelText: 'Not now',

      variant: 'primary',

      onConfirm: async () => {

        setSaving(true);

        const updatedSections = [...sections];

        if (slug === '/' || (!processingMode && pageId === 1)) {

          const heroSecData = {

            heroEyebrow,

            quoteTitle,

            title: bannerTitle,

            description: bannerDescription,

            primaryBtnLabel,

            primaryBtnLink,

            secondaryBtnLabel,

            secondaryBtnLink,

            badge1Top,

            badge1Sub,

            badge2Top,

            badge2Sub,

            visaTitle,

            visaSubtitle,

            visaDocumentsLabel,

            visaDocumentsLink,

            journeyTextTop,

            journeyTextBottom,

            journeyIllustrationUrl,

            visaIconUrl,

            visaCards,

            ...homepageSideBanners,

            bannerBgImage,

            bannerPosition,

            bannerSize,

          };

          const heroIdx = updatedSections.findIndex(s => s.type === 'Homepage Hero Banner' || s.type === 'Hero Slider');

          if (heroIdx >= 0) {

            updatedSections[heroIdx] = {

              ...updatedSections[heroIdx],

              data: {

                ...(updatedSections[heroIdx].data || {}),

                ...heroSecData,

              },

            };

          } else {

            updatedSections.unshift({

              id: 'home-hero-1',

              type: 'Homepage Hero Banner',

              title: 'Homepage Hero Banner (1920px x 640px)',

              data: heroSecData,

            });

          }

        }



        const fd = new FormData();

        if (pageId) fd.append('id', String(pageId));

        fd.append('title', title);

        fd.append('slug', slug);

        fd.append('status', draft ? 'draft' : status);

        fd.append('showInMenu', String(showInMenu));

        fd.append('parentPage', parentPage);
        fd.append('guideCategory', guideCategory);
        fd.append('guideCardData', JSON.stringify(guideCardData));

        fd.append('sections', JSON.stringify(updatedSections));

        fd.append('richText', richText);

        fd.append('metaTitle', metaTitle);

        fd.append('metaDescription', metaDescription);

        const updatedSeoSettings = slug !== '/' && pageId !== 1
          ? { ...seoSettings, innerHero: { ...(seoSettings?.innerHero || {}), eyebrow: saudiVisaEyebrow, features: saudiVisaFeatures, showSupport: showInnerHeroSupport } }
          : seoSettings;

        fd.append('seoSettings', JSON.stringify(updatedSeoSettings));

        fd.append('bannerBgImage', bannerBgImage);

        fd.append('bannerPosition', bannerPosition);

        fd.append('bannerSize', bannerSize);

        fd.append('bannerTitle', (slug === '/' || (!processingMode && pageId === 1)) ? bannerTitle : (bannerTitle || title));

        fd.append('bannerDescription', bannerDescription);



        try {

          const res = await (processingMode ? saveVisaProcessingAction(fd) : savePageAction(fd));

          if (res.success) {

            setSections(updatedSections);
            setMessage(guideEditorMode ? '✅ Guide Saved Successfully!' : '✅ Page Saved Successfully!');
            if (guideEditorMode && !pageId && 'pageId' in res && typeof res.pageId === 'number') {
              // Subsequent saves must update the newly created guide, not insert duplicates.
              window.history.replaceState(null, '', `/admin/guides/edit?id=${res.pageId}&category=${guideCategory || 'hajj'}`);
            }

            setTimeout(() => setMessage(null), 3000);

          } else {

            setMessage(`❌ Save Failed: ${res.error || 'Unknown error'}`);

          }

        } catch (error) {

          console.error('Failed to save page:', error);

          setMessage('❌ Save Failed: Unable to save the page. Please try again.');

        } finally {

          setSaving(false);

        }

      },

    });

  };



  return (

    <div id={embeddedMode ? 'embedded-page-section-editor' : undefined} className="flex flex-col gap-5 font-sans text-slate-800">

      {embeddedMode && <style>{`
        #embedded-page-section-editor :has(#shared-page-section-builder) > *:not(:has(#shared-page-section-builder)):not(#shared-page-section-builder):not(.shared-section-portal) { display: none !important; }
        #embedded-page-section-editor #shared-page-section-builder { margin: 0 !important; border: 0 !important; box-shadow: none !important; background: transparent !important; }
        #embedded-page-section-editor .page-section-builder-tabs,
        #embedded-page-section-editor .page-section-builder-heading { display: none !important; }
        #embedded-page-section-editor .page-section-builder-panel { padding: 0 !important; }
        #embedded-page-section-editor .page-section-builder-toolbar { margin: 0 !important; min-height: 0 !important; }
        #embedded-page-section-editor .page-section-add-control { position: absolute !important; top: 24px; right: 24px; z-index: 40; }
        #embedded-page-section-editor .page-section-editor-list { margin-top: 20px; border-top: 1px solid rgb(226 232 240); padding-top: 20px; }
        @media (max-width: 640px) {
          #embedded-page-section-editor .page-section-add-control { position: relative !important; top: auto; right: auto; margin-bottom: 16px; }
          #embedded-page-section-editor .page-section-builder-toolbar { justify-content: flex-start !important; }
        }
      `}</style>}



      {/* ── Top Bar Breadcrumb & Header ── */}

      <div className="sticky top-0 z-30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white/95 backdrop-blur-sm p-4 lg:px-6 rounded-3xl border border-slate-200/80 shadow-sm">

        <div className="flex items-center gap-3">

          <Link

            href={guideEditorMode ? '/admin/guides' : processingMode ? '/admin/visa-processing' : '/admin/pages'}

            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-200/90 text-slate-700 hover:border-primary hover:bg-primary hover:text-white text-xs font-bold transition-all shadow-2xs no-underline"

          >

            {guideEditorMode ? '← Back to Guides' : processingMode ? '← Back to Visa Processing' : '← Back to Pages'}

          </Link>

          <span className="text-slate-300">|</span>

          <h1 className="text-lg font-black text-slate-900 m-0 tracking-tight">{title || (guideEditorMode ? 'Guide Editor' : 'Page Editor')}</h1>

        </div>



        <div className="flex flex-wrap items-center gap-2.5">

          {message && (

            <span className={`text-xs font-bold px-3 py-1 rounded-full border ${message.startsWith('✅') ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red border-red-200'}`}>

              {message}

            </span>

          )}



          <button

            type="button"

            onClick={() => setSeoModalOpen(true)}
            disabled={processingMode}
            title={processingMode ? "Visa Processing SEO is edited in the page metadata fields below" : "Open Page SEO"}

            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-50 text-primary border border-emerald-300 text-xs font-extrabold hover:bg-primary hover:text-white transition-all cursor-pointer shadow-2xs"

          >

            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>

            <span>Page SEO</span>

          </button>



          <Link

            href={slug || '/'}

            target="_blank"

            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-all shadow-2xs no-underline"

          >

            👁 View Page

          </Link>



          <button

            type="button"

            onClick={() => handleSave(true)}

            disabled={saving}

            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200 transition-all cursor-pointer shadow-2xs disabled:opacity-50"

          >

            📄 Save Draft

          </button>



          <button

            type="button"

            onClick={() => handleSave(false)}

            disabled={saving}

            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-primary hover:bg-white hover:text-primary text-white text-xs font-black transition-all cursor-pointer shadow-md border-none disabled:opacity-50"

          >

            {saving ? 'Saving...' : guideEditorMode ? '✓ Save Guide' : '✓ Update'}

          </button>

        </div>

      </div>



      {/* Page Banner Management & Real-Time Preview */}

      {slug === '/' || (!processingMode && pageId === 1) ? (

        /* HOMEPAGE HERO BANNER EDITOR (1920px x 640px, MIN-HEIGHT 640px) */

        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm flex flex-col gap-6 min-w-0 overflow-hidden">

          <div className="flex items-center justify-between border-b border-slate-100 pb-3">

            <div className="flex items-center gap-2">

              <h3 className="text-xs font-extrabold text-slate-800 tracking-wider uppercase m-0 flex items-center gap-1.5">

                👑 HOMEPAGE HERO BANNER BACKGROUND IMAGE & CONTENT (1920PX X 640PX)

              </h3>

              <span className="text-[11px] text-gray-500 font-medium">Recommended 1920px x 640px (min-height: 640px)</span>

            </div>

            {bannerBgImage && (

              <button

                type="button"

                onClick={() => setBannerBgImage('')}

                title="Remove banner image" aria-label="Remove banner image" className="bg-red-50 text-red-500 hover:bg-red-100 border border-red-200 p-2 rounded-full cursor-pointer transition-colors inline-flex items-center justify-center"

              >

                <Trash2 className="h-4 w-4" />

              </button>

            )}

          </div>



          {/* Split Desktop Grid: Image Upload & Dropzone (Left) + Live 640px Hero Preview Card (Right) */}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch min-w-0">

            {/* Left 5-Col Upload & Main Banner Settings */}

            <div className="lg:col-span-5 flex flex-col gap-4 min-w-0">

              <div

                onClick={() => document.getElementById('hero-banner-file-input')?.click()}

                className="bg-slate-50/80 hover:bg-emerald-50/40 border-2 border-dashed border-slate-300 hover:border-primary rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all min-h-[160px]"

              >

                <input

                  type="file"

                  id="hero-banner-file-input"

                  accept="image/*"

                  className="hidden"

                  onChange={async (e) => {

                    const file = e.target.files?.[0];

                    if (file) {

                      const url = await uploadFile(file, 'banners');

                      if (url) setBannerBgImage(url);

                    }

                  }}

                />

                <div className="w-12 h-12 rounded-full bg-white shadow-sm border border-slate-200 flex items-center justify-center text-primary mb-2 text-xl">

                  ⇧

                </div>

                <span className="text-xs font-extrabold text-slate-800">

                  {bannerBgImage ? 'Click to replace hero background image' : 'Click to upload homepage hero image'}

                </span>

                <span className="text-[10px] text-gray-500 mt-1 font-medium">

                  Recommended 1920px x 640px (aspect ratio ~ 3:1, min-height 640px)

                </span>

              </div>



              <div className="grid grid-cols-2 gap-3">

                <div>

                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                    POSITION

                  </label>

                  <select

                    value={bannerPosition}

                    onChange={(e) => setBannerPosition(e.target.value)}

                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold outline-none focus:border-primary"

                  >

                    <option value="center center">Center Center</option>

                    <option value="top center">Top Center</option>

                    <option value="bottom center">Bottom Center</option>

                    <option value="left center">Left Center</option>

                    <option value="right center">Right Center</option>

                  </select>

                </div>



                <div>

                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                    SIZE

                  </label>

                  <select

                    value={bannerSize}

                    onChange={(e) => setBannerSize(e.target.value)}

                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold outline-none focus:border-primary"

                  >

                    <option value="cover">Cover (Default)</option>

                    <option value="contain">Contain</option>

                    <option value="auto">Auto / Original</option>

                  </select>

                </div>

              </div>

            </div>



            {/* Right 7-Col Real-Time Live 640px Hero Preview Box (Matching Frontend Layout 100%) */}

            <div className="lg:col-span-7 w-full min-w-0 max-w-full relative rounded-3xl overflow-hidden shadow-xl border border-slate-900/20 p-6 md:p-8 flex flex-col justify-between text-white min-h-[320px]">

              <div

                className="absolute inset-0 z-0 transition-all duration-300"

                ref={(el) => {

                  if (el) {

                    const bgUrl = (bannerBgImage || '').replace(/"/g, "'");

                    el.style.backgroundImage = `linear-gradient(100deg, rgba(10, 20, 18, .92) 0%, rgba(10, 20, 18, .72) 38%, rgba(10, 20, 18, .15) 68%)${bgUrl ? `, url("${bgUrl}")` : ""}`;

                    el.style.backgroundPosition = bannerPosition || 'center center';

                    el.style.backgroundSize = bannerSize || 'cover';

                    el.style.backgroundRepeat = 'no-repeat';

                  }

                }}

              />



              {/* Floating Top Right Badge 1 Card (Matching Frontend) */}

              <div className="absolute right-5 top-5 z-10 bg-white/95 text-slate-900 rounded-2xl p-2.5 px-3.5 shadow-lg border border-white flex items-center gap-2.5 backdrop-blur-xs">

                <div className="w-8 h-8 rounded-full bg-red/20 border border-[#DB9E30]/40 flex items-center justify-center text-red text-xs">

                  ★

                </div>

                <div>

                  <div className="text-xs font-black text-slate-900 leading-none">{badge1Top}</div>

                  <div className="text-[10px] text-gray-500 font-semibold mt-0.5">{badge1Sub}</div>

                </div>

              </div>



              {/* Floating Bottom Right Badge 2 Card (Matching Frontend) */}

              <div className="absolute right-5 bottom-5 z-10 bg-white/95 text-slate-900 rounded-2xl p-2.5 px-3.5 shadow-lg border border-white flex items-center gap-2.5 backdrop-blur-xs">

                <div className="w-8 h-8 rounded-full bg-red/20 border border-[#DB9E30]/40 flex items-center justify-center text-red text-xs">

                  🕌

                </div>

                <div>

                  <div className="text-xs font-black text-slate-900 leading-none">{badge2Top}</div>

                  <div className="text-[10px] text-gray-500 font-semibold mt-0.5">{badge2Sub}</div>

                </div>

              </div>



              {/* Main Content Area */}

              <div className="relative z-10 max-w-md space-y-3 my-auto">

                <div className="text-[11px] font-extrabold uppercase tracking-widest text-white">

                  {heroEyebrow || ''}

                </div>

                <h1

                  className="text-xl md:text-3xl font-serif text-white m-0 font-normal tracking-tight leading-tight [&>span]:text-red [&>em]:text-red [&>em]:not-italic"

                  dangerouslySetInnerHTML={{ __html: bannerTitle || title || '' }}

                />

                <p className="text-xs text-white/80 leading-relaxed font-light">

                  {bannerDescription || ""}

                </p>



                {/* Primary & Secondary Buttons Matching Frontend */}

                <div className="flex flex-wrap items-center gap-3 pt-2">

                  <span className="bg-red hover:bg-white text-white border-red hover:text-red hover:border-red font-black text-xs px-5 py-2.5 rounded-full shadow-md transition-all cursor-pointer">

                    {primaryBtnLabel || 'View Umrah Packages'}

                  </span>

                  <span className="bg-white text-primary hover:bg-primary hover:text-white font-extrabold text-xs px-5 py-2.5 rounded-full shadow-md transition-all cursor-pointer border border-primary">

                    {secondaryBtnLabel || 'Speak With an Advisor'}

                  </span>

                </div>

              </div>

            </div>

          </div>



          {/* Form Fields Grid for Banner Content Editing */}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">

            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                EYEBROW TAGLINE

              </label>

              <input

                type="text"

                value={heroEyebrow}

                onChange={(e) => setHeroEyebrow(e.target.value)}

                placeholder="e.g. Est. in UK 2001 · Licensed Pilgrimage Operator"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <div className="flex items-center justify-between mb-1">

                <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">

                  TITLE (H1)

                </label>

                <button

                  type="button"

                  onMouseDown={(e) => e.preventDefault()}

                  onClick={() => {

                    const inputEl = document.getElementById('hero-banner-title-input') as HTMLInputElement;

                    const fullText = bannerTitle || 'Your journey to <span>Makkah & Madinah</span>, guided with care.';

                    if (inputEl && inputEl.selectionStart !== null && inputEl.selectionEnd !== null && inputEl.selectionStart !== inputEl.selectionEnd) {

                      const start = inputEl.selectionStart;

                      const end = inputEl.selectionEnd;

                      const selectedText = fullText.substring(start, end);

                      const newText = fullText.substring(0, start) + `<span>${selectedText}</span>` + fullText.substring(end);

                      setBannerTitle(newText);

                    } else {

                      if (!fullText.includes('<span>')) {

                        setBannerTitle(fullText.replace(/([A-Z][a-z0-9\s&]+)$/i, '<span>$1</span>'));

                      } else {

                        setBannerTitle(fullText.replace(/<\/?span>/g, ''));

                      }

                    }

                  }}

                  className="text-[10px] font-bold text-red hover:bg-amber-100 bg-amber-50 px-2 py-0.5 rounded cursor-pointer border border-[#DB9E30]/30 transition-colors"

                  title="Highlight text and click to make it Red"

                >

                  ✨ Red Words

                </button>

              </div>

              <input

                id="hero-banner-title-input"

                type="text"

                value={bannerTitle}

                onChange={(e) => setBannerTitle(e.target.value)}

                placeholder="Headline Title..."

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div className="lg:col-span-2">

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                SUBTEXT / DESCRIPTION

              </label>

              <input

                type="text"

                value={bannerDescription}

                onChange={(e) => setBannerDescription(e.target.value)}

                placeholder="Description paragraph..."

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                PRIMARY CTA BUTTON LABEL

              </label>

              <input

                type="text"

                value={primaryBtnLabel}

                onChange={(e) => setPrimaryBtnLabel(e.target.value)}

                placeholder="View Umrah Packages →"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                PRIMARY CTA LINK

              </label>

              <input

                type="text"

                value={primaryBtnLink}

                onChange={(e) => setPrimaryBtnLink(e.target.value)}

                placeholder="#packages or /umrah-packages"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                SECONDARY CTA BUTTON LABEL

              </label>

              <input

                type="text"

                value={secondaryBtnLabel}

                onChange={(e) => setSecondaryBtnLabel(e.target.value)}

                placeholder="Speak With an Advisor"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                SECONDARY CTA LINK

              </label>

              <input

                type="text"

                value={secondaryBtnLink}

                onChange={(e) => setSecondaryBtnLink(e.target.value)}

                placeholder="/contact"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                BADGE 1 TOP TEXT

              </label>

              <input

                type="text"

                value={badge1Top}

                onChange={(e) => setBadge1Top(e.target.value)}

                placeholder="10k+"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                BADGE 1 SUBTEXT

              </label>

              <input

                type="text"

                value={badge1Sub}

                onChange={(e) => setBadge1Sub(e.target.value)}

                placeholder="Pilgrims Guided"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                BADGE 2 TOP TEXT

              </label>

              <input

                type="text"

                value={badge2Top}

                onChange={(e) => setBadge2Top(e.target.value)}

                placeholder="5★ Hotels"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                BADGE 2 SUBTEXT

              </label>

              <input

                type="text"

                value={badge2Sub}

                onChange={(e) => setBadge2Sub(e.target.value)}

                placeholder="Every Package, Every Time"

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-medium outline-none focus:border-primary"

              />

            </div>

          </div>



          <div className="mt-5 mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <label htmlFor="homepage-quote-form-title" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
              Homepage Quote Form Heading
            </label>
            <input
              id="homepage-quote-form-title"
              type="text"
              value={quoteTitle}
              onChange={(event) => setQuoteTitle(event.target.value)}
              placeholder="Get a Free Quote"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium outline-none focus:border-primary"
            />
            <p className="mb-0 mt-2 text-[11px] text-slate-500">Displayed inside the blue quote form. Social icon links are managed under Settings → Footer → Social Links.</p>
          </div>

          <HomepageSideBannerFields value={homepageSideBanners} onChange={setHomepageSideBanners} />

          {/* Homepage visa pricing cards & dynamic banner controls */}

          <div className="border-t border-slate-100 pt-5 mt-1">

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">

              <div>

                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider m-0">

                  Umrah Visa Floating Banner &amp; Pricing Cards

                </h3>

                <p className="text-[11px] text-gray-500 mt-1 mb-0">

                  Fully dynamic controls for the bottom floating banner: upload custom SVG/image icons, customize titles, and manage each visa card with uploadable SVG flags.

                </p>

              </div>

              <button

                type="button"

                onClick={() =>

                  setVisaCards((prevCards) => [

                    ...prevCards,

                    { country: '', passportLabel: 'Passport', price: '', flag: '🌐', flagImage: '', slug: '' },

                  ])

                }

                className="rounded-full bg-primary text-white px-4 py-2 text-[11px] font-extrabold hover:bg-red transition-colors cursor-pointer border-none flex items-center gap-1.5 shrink-0 shadow-xs"

              >

                <Plus className="w-3.5 h-3.5" />

                <span>Add Visa Card</span>

              </button>

            </div>



            {/* Banner Global Header Settings */}

            <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 mb-5">

              <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 mb-3 flex items-center gap-1.5">

                <span>⚙ Banner Header &amp; Branding Settings</span>

              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">

                <label className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Section Title</span>

                  <input

                    type="text"

                    value={visaTitle}

                    onChange={(e) => setVisaTitle(e.target.value)}

                    placeholder="Umrah Visa"

                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                  />

                </label>

                <label className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Section Subtitle</span>

                  <input

                    type="text"

                    value={visaSubtitle}

                    onChange={(e) => setVisaSubtitle(e.target.value)}

                    placeholder="Fast & Hassle-Free Visa Processing"

                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                  />

                </label>

                <label className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Documents Button Label</span>

                  <input

                    type="text"

                    value={visaDocumentsLabel}

                    onChange={(e) => setVisaDocumentsLabel(e.target.value)}

                    placeholder="Required Documents"

                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                  />

                </label>

                <label className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Documents Button Link</span>

                  <input

                    type="text"

                    value={visaDocumentsLink}

                    onChange={(e) => setVisaDocumentsLink(e.target.value)}

                    placeholder="/saudi-visa"

                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                  />

                </label>

              </div>



              {/* Advanced Journey & Icon Customization */}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-200/60">

                <label className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Journey Text Top</span>

                  <input

                    type="text"

                    value={journeyTextTop}

                    onChange={(e) => setJourneyTextTop(e.target.value)}

                    placeholder="YOUR JOURNEY"

                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                  />

                </label>

                <label className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Journey Text Bottom</span>

                  <input

                    type="text"

                    value={journeyTextBottom}

                    onChange={(e) => setJourneyTextBottom(e.target.value)}

                    placeholder="BEGINS HERE"

                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                  />

                </label>



                {/* Center Visa Icon (SVG / Image)

                <div className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Center Icon (SVG / Image)</span>

                  <div className="flex items-center gap-2">

                    <div className="w-9 h-9 rounded-lg bg-[#1E3A8A] flex items-center justify-center text-white shrink-0 overflow-hidden shadow-2xs">

                      {visaIconUrl ? (

                        <img src={visaIconUrl} alt="Visa Icon" className="w-5 h-5 object-contain" />

                      ) : (

                        <span className="text-xs">🪪</span>

                      )}

                    </div>

                    <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold transition-colors">

                      <Upload className="w-3 h-3" />

                      <span>{uploadingVisaIcon ? 'Uploading...' : 'Upload SVG'}</span>

                      <input

                        type="file"

                        accept=".svg,image/svg+xml,image/*"

                        className="hidden"

                        onChange={async (e) => {

                          const file = e.target.files?.[0];

                          if (file) {

                            setUploadingVisaIcon(true);

                            try {

                              const url = await uploadFile(file, 'visas');

                              if (url) setVisaIconUrl(url);

                            } finally {

                              setUploadingVisaIcon(false);

                            }

                          }

                        }}

                      />

                    </label>

                    {visaIconUrl && (

                      <button

                        type="button"

                        onClick={() => setVisaIconUrl('')}

                        className="text-[10px] text-red hover:text-red-800 font-bold cursor-pointer border-none bg-transparent"

                      >

                        Reset

                      </button>

                    )}

                  </div>

                </div> */}



                {/* Left Journey Illustration (SVG / Image) */}

                <div className="block">

                  <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">Journey Illustration (SVG / Image)</span>

                  <div className="flex items-center gap-2">

                    <div className="w-9 h-9 rounded-lg bg-white border border-slate-300 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">

                      {journeyIllustrationUrl ? (

                        <img src={journeyIllustrationUrl} alt="Journey Illustration" className="w-7 h-7 object-contain" />

                      ) : (

                        <span className="text-xs">🕋</span>

                      )}

                    </div>

                    <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold transition-colors">

                      <Upload className="w-3 h-3" />

                      <span>{uploadingJourneyIllustration ? 'Uploading...' : 'Upload SVG'}</span>

                      <input

                        type="file"

                        accept=".svg,image/svg+xml,image/*"

                        className="hidden"

                        onChange={async (e) => {

                          const file = e.target.files?.[0];

                          if (file) {

                            setUploadingJourneyIllustration(true);

                            try {

                              const url = await uploadFile(file, 'visas');

                              if (url) setJourneyIllustrationUrl(url);

                            } finally {

                              setUploadingJourneyIllustration(false);

                            }

                          }

                        }}

                      />

                    </label>

                    {journeyIllustrationUrl && (

                      <button

                        type="button"

                        onClick={() => setJourneyIllustrationUrl('')}

                        className="text-[10px] text-red hover:text-red-800 font-bold cursor-pointer border-none bg-transparent"

                      >

                        Reset

                      </button>

                    )}

                  </div>

                </div>

              </div>

            </div>



            {/* Individual Visa Cards */}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">

              {visaCards.map((card, index) => (

                <div

                  key={`visa-card-${index}`}

                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"

                >

                  {/* Top Bar: Card Label, Move Up/Down, Duplicate, Delete */}

                  <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">

                    <div className="flex items-center gap-2">

                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider">

                        Card #{index + 1}

                      </span>

                      <span className="text-xs font-bold text-slate-800 truncate max-w-[150px]">

                        {card.country || 'New Visa'}

                      </span>

                    </div>



                    <div className="flex items-center gap-1">

                      {/* Move Up */}

                      <button

                        type="button"

                        disabled={index === 0}

                        onClick={() => {

                          if (index === 0) return;

                          setVisaCards((prevCards) => {

                            const copy = [...prevCards];

                            [copy[index - 1], copy[index]] = [copy[index], copy[index - 1]];

                            return copy;

                          });

                        }}

                        title="Move Up"

                        className="p-1 rounded hover:bg-slate-100 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer border-none bg-transparent"

                      >

                        <ArrowUp className="w-3.5 h-3.5" />

                      </button>

                      {/* Move Down */}

                      <button

                        type="button"

                        disabled={index === visaCards.length - 1}

                        onClick={() => {

                          if (index === visaCards.length - 1) return;

                          setVisaCards((prevCards) => {

                            const copy = [...prevCards];

                            [copy[index + 1], copy[index]] = [copy[index], copy[index + 1]];

                            return copy;

                          });

                        }}

                        title="Move Down"

                        className="p-1 rounded hover:bg-slate-100 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer border-none bg-transparent"

                      >

                        <ArrowDown className="w-3.5 h-3.5" />

                      </button>

                      {/* Duplicate */}

                      <button

                        type="button"

                        onClick={() => {

                          setVisaCards((prevCards) => {

                            const copy = [...prevCards];

                            copy.splice(index + 1, 0, { ...card, country: `${card.country || 'Visa'} (Copy)` });

                            return copy;

                          });

                        }}

                        title="Duplicate"

                        className="p-1 rounded hover:bg-slate-100 text-gray-500 cursor-pointer border-none bg-transparent text-[11px] font-bold"

                      >

                        Duplicate

                      </button>

                      {/* Remove */}

                      <button

                        type="button"

                        onClick={() => setVisaCards((prevCards) => prevCards.filter((_, cardIndex) => cardIndex !== index))}

                        title="Delete Card"

                        className="p-1 rounded hover:bg-red-50 text-red hover:text-red-700 cursor-pointer border-none bg-transparent ml-1"

                      >

                        <Trash2 className="w-3.5 h-3.5" />

                      </button>

                    </div>

                  </div>



                  {/* Main Grid: Left Flag Upload & Preview, Right Form Fields */}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">

                    {/* Left: SVG / Flag Upload & Live Preview (4 cols) */}

                    <div className="sm:col-span-4 flex flex-col items-center justify-center p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-center">

                      <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 mb-1.5">

                        Flag / SVG Icon

                      </span>

                      {/* Preview Box */}

                      <div className="w-14 h-9 rounded-md border border-slate-300 bg-white p-0.5 flex items-center justify-center overflow-hidden shadow-2xs mb-2">

                        {card.flagImage ? (

                          <img src={card.flagImage} alt={card.country || 'Flag'} className="w-full h-full object-contain" />

                        ) : (

                          <span className="text-xl leading-none">{card.flag || '🌐'}</span>

                        )}

                      </div>



                      {/* Upload Button */}

                      <label className="w-full cursor-pointer inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary text-white hover:bg-red text-[11px] font-extrabold transition-colors shadow-2xs">

                        <Upload className="w-3 h-3" />

                        <span>{uploadingCardIndex === index ? 'Uploading...' : 'Upload SVG'}</span>

                        <input

                          type="file"

                          accept=".svg,image/svg+xml,image/png,image/webp,image/jpeg"

                          className="hidden"

                          onChange={async (e) => {

                            const file = e.target.files?.[0];

                            if (file) {

                              setUploadingCardIndex(index);

                              try {

                                const url = await uploadFile(file, 'visas');

                                if (url) {

                                  setVisaCards(prev => prev.map((item, i) => i === index ? { ...item, flagImage: url } : item));

                                }

                              } finally {

                                setUploadingCardIndex(null);

                              }

                            }

                          }}

                        />

                      </label>



                      {/* Reset SVG Button */}

                      {card.flagImage && (

                        <button

                          type="button"

                          onClick={() => {

                            setVisaCards((prevCards) => prevCards.map((item, cardIndex) => cardIndex === index ? { ...item, flagImage: '' } : item));

                          }}

                          className="text-[10px] text-red hover:text-red-800 font-bold mt-1.5 cursor-pointer border-none bg-transparent"

                        >

                          Reset to Vector Flag

                        </button>

                      )}

                    </div>



                    {/* Right: Text Fields (8 cols) */}

                    <div className="sm:col-span-8 grid grid-cols-2 gap-2.5">

                      <label className="block">

                        <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">

                          Country / Visa Title

                        </span>

                        <input

                          type="text"

                          value={card.country || ''}

                          onChange={(e) =>

                            setVisaCards((prevCards) =>

                              prevCards.map((item, cardIndex) =>

                                cardIndex === index ? { ...item, country: e.target.value } : item

                              )

                            )

                          }

                          placeholder="e.g. Indian"

                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold outline-none focus:border-primary"

                        />

                      </label>



                      <label className="block">

                        <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">

                          Passport Sub-Label

                        </span>

                        <input

                          type="text"

                          value={card.passportLabel || ''}

                          onChange={(e) =>

                            setVisaCards((prevCards) =>

                              prevCards.map((item, cardIndex) =>

                                cardIndex === index ? { ...item, passportLabel: e.target.value } : item

                              )

                            )

                          }

                          placeholder="e.g. Passport"

                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                        />

                      </label>



                      <label className="block">

                        <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">

                          Price Display

                        </span>

                        <input

                          type="text"

                          value={card.price || ''}

                          onChange={(e) =>

                            setVisaCards((prevCards) =>

                              prevCards.map((item, cardIndex) =>

                                cardIndex === index ? { ...item, price: e.target.value } : item

                              )

                            )

                          }

                          placeholder="e.g. £145"

                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-red-700 outline-none focus:border-primary"

                        />

                      </label>



                      <label className="block">

                        <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">

                          Slug / URL Link

                        </span>

                        <input

                          type="text"

                          value={card.slug || ''}

                          onChange={(e) =>

                            setVisaCards((prevCards) =>

                              prevCards.map((item, cardIndex) =>

                                cardIndex === index ? { ...item, slug: e.target.value } : item

                              )

                            )

                          }

                          placeholder="e.g. indian-passport"

                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium outline-none focus:border-primary"

                        />

                      </label>



                      <label className="col-span-2 block">

                        <span className="block text-[9px] font-extrabold text-gray-500 uppercase tracking-wide mb-1">

                          SVG / Image URL (Uploaded or External Link)

                        </span>

                        <input

                          type="text"

                          value={card.flagImage || ''}

                          onChange={(e) =>

                            setVisaCards((prevCards) =>

                              prevCards.map((item, cardIndex) =>

                                cardIndex === index ? { ...item, flagImage: e.target.value } : item

                              )

                            )

                          }

                          placeholder="Click 'Upload SVG' on left or paste /images_BHT/... URL"

                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-mono outline-none focus:border-primary"

                        />

                      </label>

                    </div>

                  </div>

                </div>

              ))}

            </div>

          </div>

        </div>

      ) : (

        /* STANDARD INNER PAGE BANNER EDITOR */

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex flex-col gap-4">

          <div className="flex items-center justify-between border-b border-slate-100 pb-3">

            <div className="flex items-center gap-2">

              <h3 className="text-xs font-extrabold text-slate-800 tracking-wider uppercase m-0 flex items-center gap-1.5">

                🖼 GLOBAL PAGE BANNER BACKGROUND IMAGE

              </h3>

              <span className="text-[11px] text-gray-500 font-medium">This banner background image applies to hero header preview</span>

            </div>

            {bannerBgImage && (

              <button

                type="button"

                onClick={() => setBannerBgImage('')}

                title="Remove banner image" aria-label="Remove banner image" className="bg-red-50 text-red-500 hover:bg-red-100 border border-red-200 p-2 rounded-full cursor-pointer transition-colors inline-flex items-center justify-center"

              >

                <Trash2 className="h-4 w-4" />

              </button>

            )}

          </div>



          {/* Split 2-Column Desktop Grid: Upload Box (Left) + Live Preview Card (Right) */}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">

            {/* Left Upload Dropzone Box */}

            <div

              onClick={() => document.getElementById('banner-file-input')?.click()}

              className="bg-slate-50/80 hover:bg-primary-50/40 border-2 border-dashed border-primary/50 hover:border-primary rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all min-h-[140px]"

            >

              <input

                type="file"

                id="banner-file-input"

                accept="image/*"

                className="hidden"

                onChange={async (e) => {

                  const file = e.target.files?.[0];

                  if (file) {

                    const url = await uploadFileToFtp(file, 'banners');

                    if (url) setBannerBgImage(url);

                  }

                }}

              />

              <div className="w-10 h-10 rounded-full bg-white shadow-xs border border-primary/20 flex items-center justify-center text-primary mb-2 text-lg">

                ⇧

              </div>

              <span className="text-xs font-extrabold text-slate-800">

                {bannerBgImage ? 'Click to replace banner image' : 'Click to upload global banner image'}

              </span>

              <span className="text-[10px] text-gray-500 mt-1 font-medium">

                Recommended 1920px x 360px (aspect ratio ~ 16:3, max 2MB)

              </span>

            </div>



            {/* Right Side Compact Real-Time Live Preview Card */}

            <div className="relative rounded-2xl overflow-hidden shadow-md flex flex-col items-start justify-start text-left text-white p-5 md:p-6 aspect-[1400/590] min-h-[220px] border border-slate-900/10">

              <div

                className="absolute inset-0 z-0 transition-all duration-300"

                ref={(el) => {

                  if (el) {

                    const bgUrl = bannerBgImage || '';
                    el.style.backgroundImage = bgUrl
                      ? `linear-gradient(90deg, rgba(3, 19, 65, 0.98) 0%, rgba(3, 19, 65, 0.9) 38%, rgba(3, 19, 65, 0.22) 78%, rgba(3, 19, 65, 0.1) 100%), url("${bgUrl.replace(/"/g, "'")}")`
                      : 'linear-gradient(90deg, rgba(3, 19, 65, 0.98), rgba(3, 19, 65, 0.1))';
                    el.style.backgroundPosition = bannerPosition || 'center center';
                    el.style.backgroundSize = bannerSize || 'cover';
                    el.style.backgroundRepeat = 'no-repeat';

                  }

                }}

              />

              <div className="relative z-10 w-full max-w-[640px]">
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#173b8e] px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-white shadow-lg">
                  <span className="text-[11px]">✈</span>
                  {slug === '/saudi-visa' ? (saudiVisaEyebrow || '') : (title || '')}
                </div>
                <h1
                  className="text-xl md:text-3xl font-serif text-white m-0 font-normal tracking-tight leading-tight [&>span]:text-red [&>em]:text-red [&>em]:not-italic"
                  dangerouslySetInnerHTML={{ __html: bannerTitle || title || 'Page Title' }}
                />
                <p className="text-[10px] md:text-xs text-white/85 leading-relaxed font-light mt-2 max-w-[520px]">
                  {bannerDescription || ''}
                </p>
                {showInnerHeroSupport && <div className="mt-4 flex items-center gap-3 max-w-[560px]">
                  {saudiVisaFeatures.map((feature, index) => (
                    <div key={index} className="flex min-w-0 items-center gap-1.5 text-[9px] leading-tight text-white/90">
                      {index > 0 && <span className="mr-1 h-7 w-px shrink-0 bg-white/30" />}
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#12357f] text-[12px] text-white">
                        {feature.icon === 'shield' ? '✓' : feature.icon === 'people' ? '♟' : '▤'}
                      </span>
                      <span>{feature.first || ''}<br />{feature.second || ''}</span>
                    </div>
                  ))}
                </div>}
              </div>

            </div>

          </div>



          {/* Compact Input Controls Row */}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end pt-2 border-t border-slate-100">

            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                POSITION

              </label>

              <select

                value={bannerPosition}

                onChange={(e) => setBannerPosition(e.target.value)}

                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold outline-none focus:border-primary"

              >

                <option value="center center">Center Center</option>

                <option value="top center">Top Center</option>

                <option value="bottom center">Bottom Center</option>

                <option value="left center">Left Center</option>

                <option value="right center">Right Center</option>

              </select>

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                SIZE

              </label>

              <select

                value={bannerSize}

                onChange={(e) => setBannerSize(e.target.value)}

                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold outline-none focus:border-primary"

              >

                <option value="cover">Cover (Default)</option>

                <option value="contain">Contain</option>

                <option value="auto">Auto / Original</option>

              </select>

            </div>



            <div>

              <div className="flex items-center justify-between mb-1">

                <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">

                  TITLE (H1)

                </label>

                <button

                  type="button"

                  onMouseDown={(e) => e.preventDefault()}

                  onClick={() => {

                    const inputEl = document.getElementById('banner-title-input') as HTMLInputElement;

                    const fullText = bannerTitle || title;

                    if (inputEl && inputEl.selectionStart !== null && inputEl.selectionEnd !== null && inputEl.selectionStart !== inputEl.selectionEnd) {

                      const start = inputEl.selectionStart;

                      const end = inputEl.selectionEnd;

                      const selectedText = fullText.substring(start, end);

                      const newText = fullText.substring(0, start) + `<span>${selectedText}</span>` + fullText.substring(end);

                      setBannerTitle(newText);

                    } else {

                      if (!fullText.includes('<span>')) {

                        setBannerTitle(fullText.replace(/([A-Z][a-z0-9\s&]+)$/i, '<span>$1</span>'));

                      } else {

                        setBannerTitle(fullText.replace(/<\/?span>/g, ''));

                      }

                    }

                  }}

                  className="text-[10px] font-bold text-red hover:bg-amber-100 bg-amber-50 px-2 py-0.5 rounded cursor-pointer border border-[#DB9E30]/30 transition-colors"

                  title="Highlight text and click to make it Red"

                >

                  ✨ Red Words

                </button>

              </div>

              <input

                id="banner-title-input"

                type="text"

                placeholder={title || 'Page Title'}

                value={bannerTitle || ''}

                onChange={(e) => setBannerTitle(e.target.value)}

                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs outline-none focus:border-primary"

              />

            </div>



            <div>

              <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                SUBTEXT / DESCRIPTION

              </label>

              <input

                type="text"

                placeholder="Description..."

                value={bannerDescription || ''}

                onChange={(e) => setBannerDescription(e.target.value)}

                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs outline-none focus:border-primary"

              />

            </div>

          </div>

          {(
            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h4 className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider m-0">INNER PAGE HERO SUPPORT CONTENT</h4>
                  <p className="text-[11px] text-gray-500 mt-1 mb-0">Edit the badge and three trust points shown below the hero copy.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="md:col-span-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600">
                  <input
                    type="checkbox"
                    checked={showInnerHeroSupport}
                    onChange={(e) => setShowInnerHeroSupport(e.target.checked)}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  SHOW BADGE AND TRUST POINTS ON INNER PAGE BANNER
                </label>
                <div>
                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">BADGE LABEL</label>
                  <input
                    type="text"
                    value={saudiVisaEyebrow}
                    onChange={(e) => setSaudiVisaEyebrow(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs outline-none focus:border-primary"
                  />
                </div>

                {saudiVisaFeatures.map((feature, index) => (
                  <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-2">FEATURE {index + 1}</div>
                    <select
                      value={feature.icon || 'document'}
                      onChange={(e) => setSaudiVisaFeatures((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, icon: e.target.value } : item))}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:border-primary mb-2"
                    >
                      <option value="document">Document icon</option>
                      <option value="people">People icon</option>
                      <option value="shield">Shield icon</option>
                    </select>
                    <input
                      type="text"
                      value={feature.first || ''}
                      onChange={(e) => setSaudiVisaFeatures((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, first: e.target.value } : item))}
                      placeholder="First line"
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:border-primary mb-2"
                    />
                    <input
                      type="text"
                      value={feature.second || ''}
                      onChange={(e) => setSaudiVisaFeatures((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, second: e.target.value } : item))}
                      placeholder="Second line"
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:border-primary"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

      )}



      {/* ── Main 2-Column Workspace ── */}

      <div className="grid min-w-0 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">



        {/* Left Column: Title & Section Builder */}

        <div className="flex flex-col gap-5">



          {/* Title & Slug Box */}

          <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs">

            <div className="mb-4">

              <label className="block text-[11px] font-extrabold text-gray-500 uppercase tracking-wider mb-1.5">

                TITLE *

              </label>

              <input

                type="text"

                value={title || ''}

                onChange={(e) => {

                  const newTitle = e.target.value;

                  setTitle(newTitle);

                  // Auto-generate slug from title unless it's home '/'

                  if (slug !== '/') {

                    const generatedSlug = '/' + newTitle

                      .toLowerCase()

                      .trim()

                      .replace(/[^\w\s-]/g, '')

                      .replace(/[\s_-]+/g, '-')

                      .replace(/^-+|-+$/g, '');

                    setSlug(generatedSlug);

                  }

                }}

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm font-bold text-slate-900 outline-none focus:border-primary transition-colors"

              />

            </div>



            <div>

              <label className="block text-[11px] font-extrabold text-gray-500 uppercase tracking-wider mb-1.5">

                SLUG *

              </label>

              <input

                type="text"

                value={slug || ''}

                onChange={(e) => setSlug(e.target.value)}

                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 outline-none focus:border-primary transition-colors"

              />

            </div>

            {(guideCategory || guideCategoryParam) && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">GUIDE CATEGORY
                    <select value={guideCategory} onChange={(e) => setGuideCategory(e.target.value as GuideCategory)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs">
                      {!guideEditorMode && <option value="">Select category</option>}<option value="hajj">Hajj Guides</option><option value="umrah">Umrah Guides</option>
                    </select>
                  </label>
                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">CARD NUMBER
                    <input type="number" min="1" value={guideCardData.number} onChange={(e) => setGuideCardData((current) => ({ ...current, number: Number(e.target.value) || 1 }))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs" />
                  </label>
                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">SVG ICON
                    <select value={guideCardData.icon} onChange={(e) => setGuideCardData((current) => ({ ...current, icon: e.target.value }))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs">
                      {GUIDE_ICON_OPTIONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                    </select>
                  </label>
                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">CARD BUTTON
                    <input type="text" value={guideCardData.buttonLabel} onChange={(e) => setGuideCardData((current) => ({ ...current, buttonLabel: e.target.value }))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs" />
                  </label>
                </div>
                <label className="mt-3 block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">CARD DESCRIPTION
                  <textarea value={guideCardData.detail} onChange={(e) => setGuideCardData((current) => ({ ...current, detail: e.target.value }))} rows={2} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs" />
                </label>
              </div>
            )}

          </div>



          {/* Dynamic Builder Tabs */}

          <div id="shared-page-section-builder" className="bg-white rounded-2xl border border-slate-100 shadow-xs">



            {/* Tab Bar Header */}

            <div className="page-section-builder-tabs flex border-b border-slate-100 bg-slate-50 px-4">

              {[

                { key: 'sections', label: guideEditorMode ? '🧱 Guide Page Sections' : '🧱 Page Sections (Dynamic)' },

                { key: 'richtext', label: '📝 Rich Text' },

                { key: 'seo', label: '🔍 SEO Center' },

              ].filter((tab) => !embeddedMode || tab.key === 'sections').map((t) => (

                <button

                  key={t.key}

                  onClick={() => setActiveTab(t.key as any)}

                  className={`px-4 py-3.5 text-xs border-x-0 border-t-0 border-b-3 font-sans transition-colors cursor-pointer ${activeTab === t.key ? 'border-b-primary text-primary font-extrabold' : 'border-b-transparent text-gray-500 font-semibold hover:text-slate-900'}`}

                >

                  {t.label}

                </button>

              ))}

            </div>



            {/* Tab Content Panel */}

            <div className="page-section-builder-panel p-6">

              {activeTab === 'sections' && (

                <div>

                  <div className="page-section-builder-toolbar flex justify-between items-center mb-5">

                    <div className="page-section-builder-heading">

                      <h3 className="text-base font-extrabold m-0 text-slate-900">{guideEditorMode ? 'Guide Page Sections' : 'Page Sections'}</h3>

                      <p className="text-xs text-soft-ink mt-1 m-0">{guideEditorMode ? 'Use the same section catalog, editors and ordering controls as Edit Pages.' : 'Build page layout with reorderable sections'}</p>

                    </div>



                    {/* Add Section Dropdown Button — Grouped by Page with Hover Preview */}

                    <div className="page-section-add-control relative" ref={dropdownRef}>

                      <button

                        type="button"

                        onClick={() => {

                          setDropdownOpen(!dropdownOpen);

                          setSectionSearch('');

                        }}

                        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary hover:bg-white hover:text-primary text-white text-xs font-extrabold transition-all cursor-pointer shadow-sm border-none"

                      >

                        <span>+ Add Section</span>

                        <span className="text-[10px]">{dropdownOpen ? '▲' : '▼'}</span>

                      </button>



                      {dropdownOpen && (
                        <div className="absolute right-0 top-full mt-2 z-50 flex flex-col w-[270px] bg-white rounded-2xl border border-slate-200 shadow-2xl animate-in fade-in slide-in-from-top-2 overflow-hidden">

                          {/* Search */}
                          <div className="p-2 border-b border-slate-100">
                            <input
                              type="text"
                              autoFocus
                              placeholder="🔍 Search sections..."
                              value={sectionSearch}
                              onChange={(e) => setSectionSearch(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"
                            />
                          </div>

                          {/* Grouped / Filtered List */}
                          <div className="overflow-y-auto max-h-[420px] p-1.5 space-y-1">
                            {sectionSearch.trim() !== '' ? (
                              (() => {
                                const results = SECTION_CATALOG.flatMap((cat) =>
                                  cat.items
                                    .filter((item) => item.type.toLowerCase().includes(sectionSearch.toLowerCase()))
                                    .map((item) => ({ ...item, catIcon: cat.icon }))
                                );
                                return results.length === 0 ? (
                                  <div className="px-3 py-4 text-xs text-soft-ink font-medium text-center">
                                    No sections match &quot;{sectionSearch}&quot;
                                  </div>
                                ) : (
                                  results.map((item, itemIndex) => (
                                    <button
                                      key={`search-${item.type}-${itemIndex}`}
                                      type="button"
                                      onClick={() => { addSection(item.type); setDropdownOpen(false); }}
                                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:text-primary hover:bg-emerald-50 transition-colors border-none cursor-pointer flex items-center justify-between gap-3 group"
                                    >
                                      <span className="flex items-center gap-2 min-w-0">
                                        <span className="text-base shrink-0">{item.catIcon}</span>
                                        <span className="truncate">{item.type}</span>
                                      </span>
                                      <span className="text-primary opacity-0 group-hover:opacity-100 text-xs font-black transition-opacity shrink-0">+ Add</span>
                                    </button>
                                  ))
                                );
                              })()
                            ) : (
                              SECTION_CATALOG.map((cat) => (
                                <div key={cat.category}>
                                  <div className="flex items-center gap-1.5 bg-ink/5 px-2 py-1 mt-1 rounded-md">
                                    <span className="text-sm shrink-0">{cat.icon}</span>
                                    <span className="text-[12px] font-extrabold uppercase tracking-widest text-ink whitespace-nowrap">{cat.category}</span>
                                  </div>
                                  {cat.items.map((item, itemIndex) => (
                                    <button
                                      key={`${cat.category}-${item.type}-${itemIndex}`}
                                      type="button"
                                      onClick={() => { addSection(item.type); setDropdownOpen(false); }}
                                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:text-primary hover:bg-emerald-50 transition-colors border-none cursor-pointer flex items-center justify-between gap-3 group"
                                    >
                                      <span className="truncate">{item.type}</span>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {item.pages.slice(0, 1).map((pg) => (
                                          <span key={pg} className="hidden group-hover:inline-block text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 whitespace-nowrap">{pg}</span>
                                        ))}
                                        <span className="text-primary opacity-0 group-hover:opacity-100 text-xs font-black transition-opacity">+ Add</span>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                    </div>

                  </div>



                  {/* Section List */}

                  <div className="page-section-editor-list flex flex-col gap-3">

                    {sections.map((sec, index) => (

                      <div

                        key={sec.id}

                        className={`border rounded-lg px-2.5 py-1 cursor-pointer text-xs font-semibold transition-colors ${editingSectionId === sec.id ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-slate-900'}`}

                      >

                        <div className="flex items-center justify-between">

                          <div className="flex items-center gap-3">

                            <div className="flex flex-col gap-0.5">

                              <button

                                disabled={index === 0}

                                onClick={() => moveSection(index, -1)}

                                className="font-sans"

                              >

                                ▲

                              </button>

                              <button

                                disabled={index === sections.length - 1}

                                onClick={() => moveSection(index, 1)}

                                className="font-sans"

                              >

                                ▼

                              </button>

                            </div>

                            <span className="flex items-center justify-center font-extrabold text-primary">

                              {sec.type.substring(0, 2).toUpperCase()}

                            </span>

                            <div>

                              <div className="text-xs font-bold text-slate-900">{sec.type}</div>

                              <div className="text-[11px] text-white">{sec.title || sec.data?.title || `Section ${index + 1}`}</div>

                            </div>

                          </div>



                          <div className="flex gap-2 items-center">

                            <button

                              type="button"

                              onClick={() => setSections((prevSections) => prevSections.map((section) => section.id === sec.id ? { ...section, hidden: section.hidden !== true } : section))}

                              className={`border rounded-lg px-2.5 py-1 cursor-pointer text-xs font-semibold transition-colors ${sec.hidden === true ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-slate-300 bg-white text-slate-900'}`}

                            >

                              {sec.hidden === true ? 'Hidden' : 'Visible'}

                            </button>

                            <button

                              onClick={() => setEditingSectionId(editingSectionId === sec.id ? null : sec.id)}

                              className={`border rounded-lg px-2.5 py-1 cursor-pointer text-xs font-semibold transition-colors ${editingSectionId === sec.id ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-slate-900'}`}

                            >

                              {editingSectionId === sec.id ? 'Close Editor' : '✎ Edit Section'}

                            </button>

                            <button

                              onClick={() => removeSection(sec.id)}

                              className="border border-red-300 bg-red-100 text-red rounded-lg px-2.5 py-1 cursor-pointer text-xs font-bold hover:bg-red-200 transition-colors flex items-center gap-1.5"

                              title="Delete entire section"

                            >

                              <Trash2 className="w-3 h-3" />

                            </button>

                          </div>

                        </div>



                        {/* Inline Section Editor Panel */}

                        {editingSectionId === sec.id && (

                          <div className="pt-4 border-t border-slate-200 flex flex-col gap-3">

                            {sec.type === 'Featured Travel Experiences' && (
                              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
                                <div>
                                  <h4 className="m-0 text-sm font-extrabold text-primary">Featured Travel Experiences</h4>
                                  <p className="mb-0 mt-1 text-xs text-slate-600">Edit all text and routes here. Reorder cards, hide individual cards, or upload images. Save the page to publish changes.</p>
                                </div>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                  {([
                                    ['eyebrow', 'Small heading'],
                                    ['title', 'Section title'],
                                  ] as const).map(([field, label]) => (
                                    <label key={field} className="block text-xs font-bold text-slate-700">{label}
                                      <input type="text" value={sec.data?.[field] || ''} onChange={e => updateSectionData(sec.id, field, e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900" />
                                    </label>
                                  ))}
                                </div>
                                <label className="block text-xs font-bold text-slate-700">Subtitle
                                  <textarea rows={2} value={sec.data?.subtitle || ''} onChange={e => updateSectionData(sec.id, 'subtitle', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900" />
                                </label>
                                <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
                                  <span className="text-xs font-bold text-primary">Travel cards ({Array.isArray(sec.data?.items) ? sec.data.items.length : 0})</span>
                                  <button type="button" className="rounded-full bg-primary px-3 py-2 text-xs font-semibold text-white" onClick={() => {
                                    const items = Array.isArray(sec.data?.items) ? sec.data.items : [];
                                    updateSectionData(sec.id, 'items', [...items, { id: `travel-${Date.now()}`, icon: 'globe', title: 'New Travel Experience', description: '', details: '', buttonLabel: 'Enquire Now', buttonHref: '/contact', image: '', visible: true }]);
                                  }}>+ Add Card</button>
                                </div>
                                {(Array.isArray(sec.data?.items) ? sec.data.items : []).map((card: any, cardIndex: number) => {
                                  const items: any[] = Array.isArray(sec.data?.items) ? sec.data.items : [];
                                  const changeCard = (key: string, value: any) => updateSectionData(sec.id, 'items', items.map((item: any, idx: number) => idx === cardIndex ? { ...item, [key]: value } : item));
                                  const moveCard = (offset: number) => {
                                    const next = [...items];
                                    const target = cardIndex + offset;
                                    if (target < 0 || target >= next.length) return;
                                    [next[cardIndex], next[target]] = [next[target], next[cardIndex]];
                                    updateSectionData(sec.id, 'items', next);
                                  };
                                  return (
                                    <div key={card.id || cardIndex} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <strong className="text-xs text-primary">CARD {cardIndex + 1}</strong>
                                        <div className="flex items-center gap-2">
                                          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                            <input type="checkbox" checked={card.visible !== false} onChange={e => changeCard('visible', e.target.checked)} /> Show card
                                          </label>
                                          <button type="button" disabled={cardIndex === 0} onClick={() => moveCard(-1)} title="Move card up" aria-label="Move card up" className="rounded border bg-white p-1.5 disabled:opacity-30"><MoveUp className="h-4 w-4" /></button>
                                          <button type="button" disabled={cardIndex === items.length - 1} onClick={() => moveCard(1)} title="Move card down" aria-label="Move card down" className="rounded border bg-white p-1.5 disabled:opacity-30"><MoveDown className="h-4 w-4" /></button>
                                          <button type="button" onClick={() => updateSectionData(sec.id, 'items', items.filter((_: any, idx: number) => idx !== cardIndex))} title="Delete card" aria-label="Delete card" className="rounded border border-red-200 bg-red-50 p-1.5 text-red-700"><Trash2 className="h-4 w-4" /></button>
                                        </div>
                                      </div>
                                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                        <label className="block text-xs font-semibold text-slate-700">Card title
                                          <input type="text" value={card.title || ''} onChange={e => changeCard('title', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" />
                                        </label>
                                        <label className="block text-xs font-semibold text-slate-700">Card icon
                                          <select value={card.icon || 'globe'} onChange={e => changeCard('icon', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">
                                            <option value="landmark">Mosque / Landmark</option><option value="plane">Flight</option><option value="ship">Cruise Ship</option><option value="globe">Worldwide / Globe</option>
                                          </select>
                                        </label>
                                      </div>
                                      <label className="block text-xs font-semibold text-slate-700">Short description
                                        <textarea rows={2} value={card.description || ''} onChange={e => changeCard('description', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" />
                                      </label>
                                      <label className="block text-xs font-semibold text-slate-700">Destinations / highlights (one line per bullet)
                                        <textarea rows={3} value={card.details || ''} onChange={e => changeCard('details', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" />
                                      </label>
                                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                        <label className="block text-xs font-semibold text-slate-700">Button text
                                          <input type="text" value={card.buttonLabel || ''} onChange={e => changeCard('buttonLabel', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" />
                                        </label>
                                        <label className="block text-xs font-semibold text-slate-700">Button URL (for example /contact)
                                          <input type="text" value={card.buttonHref || ''} onChange={e => changeCard('buttonHref', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" />
                                        </label>
                                      </div>
                                      <div>
                                        <label className="mb-1 block text-xs font-semibold text-slate-700">Optional card image</label>
                                        <ImageUploadWidget value={card.image || ''} onChange={url => changeCard('image', url)} compact />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {(sec.type === 'Makkah Hotels Directory' || sec.type === 'Madinah Hotels Directory') && (() => {
                              const sectionCategoryId = Number(sec.data?.categoryId || 0);
                              const selectedCategory = hotelCategories.find(category => Number(category.id) === sectionCategoryId);
                              const chosenIds: number[] = Array.isArray(sec.data?.hotelIds) ? sec.data.hotelIds.map(Number).filter((id: number) => Number.isSafeInteger(id)) : [];
                              const availableHotels = directoryHotels.filter(hotel => Number(hotel.categoryId) === sectionCategoryId && hotel.isPublished !== false);
                              const selectedHotels = chosenIds.map(id => availableHotels.find(hotel => Number(hotel.id) === id)).filter(Boolean);
                              const addHotel = (id: number) => {
                                if (!id || chosenIds.includes(id)) return;
                                updateSectionData(sec.id, 'hotelIds', [...chosenIds, id]);
                                setHotelPickerSelection(prev => ({ ...prev, [sec.id]: '' }));
                              };
                              return <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-3">
                                <h4 className="text-sm font-bold text-primary">Hotel Directory Selector</h4>
                                <p className="text-xs text-slate-600">First select a hotel category, then pick the exact hotels to display. Only selected published hotels appear on the website.</p>
                                <label className="block text-xs font-bold text-slate-700">Section heading
                                  <input className="mt-1 block w-full rounded border border-slate-300 px-3 py-2 text-xs" type="text" value={sec.data?.title || ''} onChange={e => updateSectionData(sec.id, 'title', e.target.value)} />
                                </label>
                                <label className="block text-xs font-bold text-slate-700">1. Hotel category
                                  <select className="mt-1 block w-full rounded border border-slate-300 px-3 py-2 text-xs" value={sectionCategoryId || ''}
                                    onChange={e => {
                                      const id = Number(e.target.value) || 0;
                                      // Reset selected hotels to prevent accidental mixing across categories.
                                      setSections(prev => prev.map(item => item.id === sec.id ? { ...item, data: { ...(item.data || {}), categoryId: id, hotelIds: [] } } : item));
                                      setHotelPickerSelection(prev => ({ ...prev, [sec.id]: '' }));
                                    }}>
                                    <option value="">Select a category</option>
                                    {hotelCategories.filter(category => category.isPublished !== false && hotelCategoryMatchesSection(category, sec.type)).map(category => <option key={category.id} value={category.id}>{category.name} ({directoryHotels.filter(hotel => Number(hotel.categoryId) === Number(category.id) && hotel.isPublished !== false).length} hotels)</option>)}
                                  </select>
                                </label>
                                {selectedCategory && <>
                                  <label className="block text-xs font-bold text-slate-700">2. Select a hotel
                                    <div className="mt-1 flex flex-wrap gap-2">
                                      <select className="min-w-[180px] flex-1 rounded border border-slate-300 px-3 py-2 text-xs" value={hotelPickerSelection[sec.id] || ''} onChange={e => setHotelPickerSelection(prev => ({ ...prev, [sec.id]: e.target.value }))}>
                                        <option value="">Choose a hotel</option>
                                        {availableHotels.filter(hotel => !chosenIds.includes(Number(hotel.id))).map(hotel => <option key={hotel.id} value={hotel.id}>{hotel.name}</option>)}
                                      </select>
                                      <button type="button" className="rounded bg-primary px-3 py-2 text-xs font-semibold text-white" disabled={!hotelPickerSelection[sec.id]} onClick={() => addHotel(Number(hotelPickerSelection[sec.id]))}>+ Add hotel</button>
                                    </div>
                                  </label>
                                  <button type="button" className="rounded border border-primary px-3 py-2 text-xs font-semibold text-primary" onClick={() => updateSectionData(sec.id, 'hotelIds', [...chosenIds, ...availableHotels.map(h => Number(h.id)).filter(id => !chosenIds.includes(id))])}>+ Add all hotels in {selectedCategory.name}</button>
                                  <div className="space-y-2">
                                    <p className="text-xs font-bold text-slate-700">Selected hotels ({selectedHotels.length})</p>
                                    {selectedHotels.length === 0 && <p className="text-xs text-gray-500">No hotels selected. Add hotels above to display this section on the website.</p>}
                                    {selectedHotels.map((hotel: any, index: number) => <div key={hotel.id} className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs">
                                      {hotel.imageUrl && <img src={hotel.imageUrl} alt="" className="h-10 w-12 rounded object-cover" />}
                                      <span className="min-w-0 flex-1 font-semibold text-slate-800">{hotel.name}</span>
                                      <button type="button" title="Move up" disabled={index === 0} onClick={() => { const ids = [...chosenIds];[ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]; updateSectionData(sec.id, 'hotelIds', ids); }} className="rounded border px-2 py-1 disabled:opacity-30">↑</button>
                                      <button type="button" title="Move down" disabled={index === selectedHotels.length - 1} onClick={() => { const ids = [...chosenIds];[ids[index + 1], ids[index]] = [ids[index], ids[index + 1]]; updateSectionData(sec.id, 'hotelIds', ids); }} className="rounded border px-2 py-1 disabled:opacity-30">↓</button>
                                      <button type="button" title="Remove hotel" onClick={() => updateSectionData(sec.id, 'hotelIds', chosenIds.filter(id => id !== Number(hotel.id)))} className="rounded border border-red-300 px-2 py-1 font-bold text-red">Remove</button>
                                    </div>)}
                                  </div>
                                </>}
                              </div>;
                            })()}

                            {['Package Detail Blocks', 'Package Flight Details', 'Package Hotel Details', 'Package Occupancy Prices', 'Package Inclusions', 'Package Detail Gallery'].includes(sec.type) && (
                              <div className="rounded-xl border p-4 bg-white space-y-3">
                                <h4 className="text-sm font-bold text-primary">Package Detail Sections</h4>
                                <p className="text-xs text-gray-500">Select one published package. Content, hotels, prices and inclusions are read directly from its detail-page records.</p>
                                <label className="block text-xs font-semibold">Package
                                  <select className="block w-full p-2 border rounded mt-1" value={sec.data?.packageId || 0} onChange={e => {
                                    updateSectionData(sec.id, 'packageId', Number(e.target.value));
                                    // Hotel overrides belong to their selected package.
                                    updateSectionData(sec.id, 'hotelCards', null);
                                  }}>
                                    <option value={0}>Select a package</option>
                                    {allPackages.filter(p => p.status !== 'draft' && p.status !== 'sold_out').map(p => <option key={p.id} value={p.id}>{p.type?.toUpperCase()} - {p.title}</option>)}
                                  </select>
                                </label>
                                {(['showOverview', 'showFlight', 'showHotels', 'showPrices', 'showInclusions', 'showGallery'] as const).map(key => <label key={key} className="inline-flex items-center gap-2 mr-4 text-xs">
                                  <input type="checkbox" checked={sec.data?.[key] !== false} onChange={e => updateSectionData(sec.id, key, e.target.checked)} /> {key.replace(/^show/, 'Show ')}
                                </label>)}
                                {(sec.type === 'Package Hotel Details' || sec.type === 'Package Detail Blocks') && (() => {
                                  const selected = allPackages.find(p => Number(p.id) === Number(sec.data?.packageId));
                                  if (!selected) return <p className="text-xs text-gray-500">Select a package to edit hotel cards for this section.</p>;
                                  const hotelCards = sec.data?.hotelCards;
                                  const overridden = Array.isArray(hotelCards);
                                  const currentHotels = overridden ? hotelCards : getPackageHotelEntries(selected.detailPageData, selected.cardData, selected);
                                  return <div className="pt-3 border-t border-slate-200 space-y-3">
                                    <div className="flex flex-wrap gap-2 items-center justify-between">
                                      <div>
                                        <h5 className="font-bold text-sm text-primary">Hotel details for this section</h5>
                                        <p className="text-xs text-gray-500">{overridden ? 'Custom hotel cards are saved with this page section only.' : 'Currently using live hotel details from the selected package.'}</p>
                                      </div>
                                      {overridden ? <button type="button" className="text-xs border border-slate-300 rounded-lg px-3 py-2" onClick={() => updateSectionData(sec.id, 'hotelCards', null)}>Reset to live package hotels</button>
                                        : <button type="button" className="text-xs bg-primary text-white rounded-lg px-3 py-2" onClick={() => updateSectionData(sec.id, 'hotelCards', currentHotels.map((hotel: any) => ({ ...hotel })))}>Customize hotels for this section</button>}
                                    </div>
                                    {overridden && <PackageHotelCardsEditor
                                      hotels={currentHotels}
                                      onChange={hotels => updateSectionData(sec.id, 'hotelCards', hotels)}
                                      title="Editable hotels on this CMS section"
                                    />}
                                  </div>;
                                })()}
                              </div>
                            )}

                            {(sec.type === 'Plan Your Own Package Form' || sec.type === 'Flight Enquiry Form') && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                                <h4 className="text-sm font-bold text-primary">{sec.type}</h4>
                                <p className="text-xs text-gray-500">
                                  {sec.type === 'Plan Your Own Package Form'
                                    ? 'Name, email, phone and number of days. Enquiries are saved under Quotes and use the existing Get a Free Quote email routing.'
                                    : 'Name, email, phone, traveling date, return date and flight option. Enquiries appear under Flights and use existing Flight Booking emails.'}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {([['title', 'Section heading'], ['buttonText', 'Submit button text'], ['maxWidth', 'Maximum width (e.g. 1400px)']] as const).map(([field, label]) => (
                                    <label key={field} className="block text-xs font-semibold text-slate-700">{label}
                                      <input type="text" maxLength={field === 'maxWidth' ? 8 : 140}
                                        value={sec.data?.[field] ?? ''}
                                        onChange={e => updateSectionData(sec.id, field, e.target.value)}
                                        className="mt-1 block w-full rounded border border-slate-300 p-2 text-sm" />
                                    </label>
                                  ))}
                                </div>
                                <label className="block text-xs font-semibold text-slate-700">
                                  {sec.type === 'Plan Your Own Package Form' ? 'Number of Days options (comma-separated numbers 1–90)' : 'Flight Options (one per line)'}
                                  <textarea rows={3}
                                    value={sec.type === 'Plan Your Own Package Form' ? (sec.data?.dayOptions ?? '7, 10, 14, 21, 28') : (sec.data?.flightOptions ?? 'Return Flight\nOne Way\nFlexible')}
                                    onChange={e => updateSectionData(sec.id, sec.type === 'Plan Your Own Package Form' ? 'dayOptions' : 'flightOptions', e.target.value)}
                                    className="mt-1 block w-full rounded border border-slate-300 p-2 text-sm" />
                                </label>
                                <Link href="/admin/settings" className="text-xs font-semibold text-primary underline">Manage existing form email routing and templates</Link>
                              </div>
                            )}

                            {sec.type === 'Umrah Enquiry 2026-27 Form' && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                                <h4 className="text-sm font-bold text-primary">Umrah Enquiry 2026-27 Form</h4>
                                <p className="text-xs text-gray-500">Move this section to position the form. Configure its fields and separate admin/customer email templates under Settings &gt; Forms.</p>
                                <label className="block text-xs font-semibold text-slate-700">
                                  Form heading
                                  <input type="text" maxLength={140} value={sec.data?.title ?? 'Umrah Enquiry 2026-27'}
                                    onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}
                                    className="block w-full p-2 border border-slate-300 rounded mt-1" />
                                </label>
                                <Link href="/admin/settings" className="text-xs font-semibold text-primary underline">Configure form fields and email templates</Link>
                              </div>
                            )}

                            {sec.type === 'YOSR Al Mashaer Hajj Form' && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                                <h4 className="text-sm font-bold text-primary">YOSR Al Mashaer Hajj Form</h4>
                                <p className="text-xs text-gray-500">Branded form with its own Settings &gt; Forms configuration, admin email and customer email. Move this section to choose its page position.</p>
                                <label className="block text-xs font-semibold text-slate-700">
                                  Heading beside logo
                                  <input type="text" maxLength={140} value={sec.data?.title ?? 'Register for Hajj 2027'}
                                    onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}
                                    className="block w-full p-2 border border-slate-300 rounded mt-1" />
                                </label>
                                <Link href="/admin/settings" className="text-xs font-semibold text-primary underline">Configure YOSR form fields and email templates</Link>
                              </div>
                            )}

                            {sec.type === 'Hajj 2027 Registration Form' && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                                <h4 className="text-sm font-bold text-primary">Hajj 2027 Registration Form</h4>
                                <p className="text-xs text-gray-500">Move this section up or down to set its frontend position. Form fields, options, and admin/customer email templates are managed globally in Settings &gt; Forms &gt; Hajj 2027 Registration Form.</p>
                                <label className="block text-xs font-semibold text-slate-700">
                                  Form heading
                                  <input type="text" maxLength={140} value={sec.data?.title ?? 'Register for Hajj 2027'}
                                    onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}
                                    className="block w-full p-2 border border-slate-300 rounded mt-1" />
                                </label>
                                <label className="block text-xs font-semibold text-slate-700">
                                  Display style
                                  <select value={sec.data?.branded === true ? 'branded' : 'standard'}
                                    onChange={(e) => updateSectionData(sec.id, 'branded', e.target.value === 'branded')}
                                    className="block w-full p-2 border border-slate-300 rounded mt-1">
                                    <option value="standard">Standard heading above the form</option>
                                    <option value="branded">Logo and red heading inside form card</option>
                                  </select>
                                </label>
                                <Link href="/admin/settings" className="text-xs font-semibold text-primary underline">Configure form fields and email templates</Link>
                              </div>
                            )}

                            {/* Universal Section Header Block (Eyebrow, Heading, Description) - Hidden for Blog sections */}

                            {sec.type === 'Banner Logo' && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4">
                                <div className="mb-3">
                                  <h4 className="m-0 text-sm font-extrabold text-primary">Banner Logo</h4>
                                  <p className="mt-1 mb-0 text-xs text-slate-500">This image appears in a highlighted card on the right side of this page&apos;s hero banner. It does not affect other pages.</p>
                                </div>
                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                  <div>
                                    <label className="mb-1 block text-[10px] font-bold text-slate-600">LOGO IMAGE</label>
                                    <ImageUploadWidget
                                      value={sec.data?.image || ''}
                                      onChange={(url) => updateSectionData(sec.id, 'image', url)}
                                      subfolder="banners"
                                    />
                                  </div>
                                  <div className="flex flex-col gap-3">
                                    <label className="block text-[10px] font-bold text-slate-600">
                                      ALT TEXT
                                      <input
                                        type="text"
                                        value={sec.data?.alt || ''}
                                        onChange={(e) => updateSectionData(sec.id, 'alt', e.target.value)}
                                        placeholder="e.g. BAAN Holding Hajj"
                                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-normal text-slate-900"
                                      />
                                    </label>
                                  </div>
                                </div>
                              </div>
                            )}

                            {sec.type !== 'Banner Logo' && sec.type !== 'Latest Blogs Grid' && sec.type !== 'Blog Posts Carousel' && sec.type !== 'Testimonials' && sec.type !== 'Hajj Services Grid' && sec.type !== 'Elegant Text Content' && sec.type !== 'Elegant Video Section' && sec.type !== 'Video Grid' && sec.type !== 'Pilgrimage Offers & Quick Links' && sec.type !== 'Text Block (Rich Text)' && sec.type !== 'HTML Widget' && sec.type !== 'PDF Embed Preview' && sec.type !== 'Packages Content (Rich Text)' && sec.type !== 'Plan Your Own Package Form' && sec.type !== 'Flight Enquiry Form' && sec.type !== 'Hajj 2027 Registration Form' && sec.type !== 'YOSR Al Mashaer Hajj Form' && sec.type !== 'Umrah Enquiry 2026-27 Form' && !['Package Detail Blocks', 'Package Flight Details', 'Package Hotel Details', 'Package Occupancy Prices', 'Package Inclusions', 'Package Detail Gallery'].includes(sec.type) && (

                              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col gap-2">

                                <span className="text-[11px] font-extrabold text-primary uppercase flex items-center gap-1.5">

                                  ✏️ SECTION HEADING & BADGE CONTENT

                                </span>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">SECTION EYEBROW / BADGE TEXT</label>

                                    <input

                                      type="text"

                                      value={sec.type === 'Homepage Hero Banner' || sec.type === 'Hero Slider' ? heroEyebrow : (sec.data?.eyebrow ?? '')}

                                      onChange={(e) => {
                                        if (sec.type === 'Homepage Hero Banner' || sec.type === 'Hero Slider') {
                                          setHeroEyebrow(e.target.value);
                                          updateSectionData(sec.id, 'heroEyebrow', e.target.value);
                                        } else {
                                          updateSectionData(sec.id, 'eyebrow', e.target.value);
                                        }
                                      }}

                                      placeholder="e.g. Exclusive Upcoming / Who We Are"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">SECTION MAIN HEADING</label>

                                    <input

                                      type="text"

                                      value={sec.type === 'Homepage Hero Banner' || sec.type === 'Hero Slider' ? bannerTitle : (sec.data?.title ?? sec.title ?? '')}

                                      onChange={(e) => {
                                        if (sec.type === 'Homepage Hero Banner' || sec.type === 'Hero Slider') setBannerTitle(e.target.value);
                                        updateSectionData(sec.id, 'title', e.target.value);
                                      }}

                                      placeholder="e.g. Umrah Packages from UK"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                </div>

                                <div>

                                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">SECTION SUBTITLE / INTRO PARAGRAPH</label>

                                  <textarea

                                    rows={2}

                                    value={sec.type === 'Homepage Hero Banner' || sec.type === 'Hero Slider' ? bannerDescription : (sec.data?.description ?? '')}

                                    onChange={(e) => {
                                      if (sec.type === 'Homepage Hero Banner' || sec.type === 'Hero Slider') setBannerDescription(e.target.value);
                                      updateSectionData(sec.id, 'description', e.target.value);
                                    }}

                                    placeholder="Section introduction or sub-header details..."

                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-sans text-slate-900 bg-white"

                                  />

                                </div>

                              </div>

                            )}

                            {sec.type === 'Video Grid' && (
                              <div className="mt-1 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
                                <div>
                                  <h4 className="m-0 text-xs font-extrabold uppercase text-primary">Video Grid</h4>
                                  <p className="mb-0 mt-1 text-[11px] text-slate-500">Choose videos from the global library. Edit a video once from the Videos sidebar menu to update it on every page.</p>
                                </div>
                                <div className="grid gap-3 md:grid-cols-2">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Subheading
                                    <input
                                      type="text"
                                      value={sec.data?.subheading || ''}
                                      onChange={(e) => updateSectionData(sec.id, 'subheading', e.target.value)}
                                      placeholder="Luxury Hajj Videos"
                                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                                    />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Heading
                                    <input
                                      type="text"
                                      value={sec.data?.title || ''}
                                      onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}
                                      placeholder="Hajj Packages 2027"
                                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                                    />
                                  </label>
                                </div>
                                <div className="space-y-2 border-t border-slate-100 pt-3">
                                  <span className="text-[11px] font-extrabold uppercase text-primary">Global Videos</span>
                                  <VideoLibraryPicker
                                    value={Array.isArray(sec.data?.videos) ? sec.data.videos : []}
                                    onChange={(videos) => updateSectionData(sec.id, 'videos', videos)}
                                  />
                                </div>
                              </div>
                            )}

                            {(sec.type === 'Latest Blogs Grid' || sec.type === 'Blog Posts Carousel') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center pb-2 border-b border-slate-200">

                                  <span className="text-xs font-extrabold text-primary uppercase">

                                    BLOG DISPLAY SETTINGS

                                  </span>

                                  <Link

                                    href="/admin/blogs/edit"

                                    target="_blank"

                                    className="bg-primary text-white rounded-md px-3 py-1 text-xs font-bold no-underline hover:bg-white hover:text-primary transition-colors"

                                  >

                                    Create New Blog

                                  </Link>

                                </div>



                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">SECTION BACKGROUND IMAGE</label>

                                    <ImageUploadWidget

                                      value={sec.data?.image || sec.data?.thumbnail || ''}

                                      onChange={(url) => updateSectionData(sec.id, 'image', url)}

                                      subfolder="blogs"

                                    />

                                  </div>



                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">TITLE (H2)</label>

                                    <input

                                      type="text"

                                      value={sec.data?.title || sec.title || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}

                                      placeholder="Section Main Heading (H2)..."

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>



                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">PUBLISHED DATE</label>

                                    <input

                                      type="text"

                                      value={sec.data?.publishedDate || sec.data?.date || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'publishedDate', e.target.value)}

                                      placeholder="e.g. August 4, 2026..."

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                </div>



                                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between">

                                  <div>

                                    <div className="text-xs font-bold text-slate-800">Blog Manager & Detail Page Popups</div>

                                    <div className="text-[11px] text-white">Manage all articles, image thumbnails, titles, dates, and rich text editor popup for each blog card.</div>

                                  </div>

                                  <Link

                                    href="/admin/blogs"

                                    target="_blank"

                                    className="bg-primary text-white px-3.5 py-1.5 rounded-lg text-xs font-bold no-underline hover:bg-white hover:text-primary transition-colors"

                                  >

                                    Open Blog Manager ⚙️

                                  </Link>

                                </div>

                              </div>

                            )}



                            {sec.type === 'Testimonials' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <span className="text-[11px] font-extrabold text-primary uppercase">

                                  ⭐ Testimonials Settings

                                </span>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">EYEBROW LABEL</label>

                                    <input

                                      type="text"

                                      value={sec.data?.eyebrow || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'eyebrow', e.target.value)}

                                      placeholder="e.g. HAPPY PILGRIMS"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">SECTION HEADING</label>

                                    <input

                                      type="text"

                                      value={sec.data?.title || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}

                                      placeholder="e.g. What our clients say"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">GOOGLE REVIEW COUNT</label>

                                    <input

                                      type="text"

                                      value={sec.data?.reviewCount || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'reviewCount', e.target.value)}

                                      placeholder="e.g. 942"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">CTA BUTTON LABEL</label>

                                    <input

                                      type="text"

                                      value={sec.data?.ctaLabel || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'ctaLabel', e.target.value)}

                                      placeholder="e.g. Write A Review"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">GOOGLE PLACES API KEY</label>

                                    <input

                                      type="password"

                                      value={sec.data?.apiKey || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'apiKey', e.target.value)}

                                      placeholder="API Key"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">GOOGLE PLACE ID</label>

                                    <input

                                      type="text"

                                      value={sec.data?.placeId || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'placeId', e.target.value)}

                                      placeholder="Place ID"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div className="md:col-span-2">

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">GOOGLE REVIEWS LINK (For CTA Button)</label>

                                    <input

                                      type="text"

                                      value={sec.data?.reviewLink || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'reviewLink', e.target.value)}

                                      placeholder="e.g. https://maps.app.goo.gl/..."

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 bg-white"

                                    />

                                  </div>

                                </div>

                                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between">

                                  <div>

                                    <div className="text-xs font-bold text-slate-800">Testimonial Cards</div>

                                    <div className="text-[11px] text-slate-600">Only admin-entered, verified reviews are published. Add a list of review objects with name, review, date, rating and avatarImg.</div>
                                    <textarea key={sec.id} rows={6} className="mt-2 w-full border rounded-lg p-2 text-xs font-mono" defaultValue={JSON.stringify(sec.data?.reviews || [], null, 2)} onBlur={(e) => { try { const parsed = JSON.parse(e.target.value); if (Array.isArray(parsed)) updateSectionData(sec.id, 'reviews', parsed); else alert('Reviews must be a JSON array.'); } catch { alert('Invalid JSON reviews. Correct it before saving.'); } }} />

                                  </div>

                                </div>

                              </div>

                            )}



                            {sec.type === 'Stats Grid' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2.5">

                                <div className="flex items-center justify-between">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">📊 KPI Stat Items (Value & Label)</span>

                                  <button

                                    type="button"

                                    onClick={() => {

                                      const currentItems = [...((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                        { value: '25+', label: 'Years Serving UK' },

                                        { value: '10,000+', label: 'Pilgrims Guided' },

                                        { value: '5★', label: 'Hotels, Every Package' }

                                      ])];

                                      currentItems.push({ value: '100%', label: 'New KPI' });

                                      updateSectionData(sec.id, 'items', currentItems);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer hover:bg-white hover:text-primary"

                                  >

                                    + Add KPI

                                  </button>

                                </div>

                                {((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                  { value: '25+', label: 'Years Serving UK' },

                                  { value: '10,000+', label: 'Pilgrims Guided' },

                                  { value: '5★', label: 'Hotels, Every Package' }

                                ]).map((stat: any, sIdx: number, allItems: any[]) => {

                                  const isFirst = sIdx === 0;

                                  const isLast = sIdx === allItems.length - 1;

                                  return (

                                    <div key={sIdx} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">

                                      <div className="flex flex-col gap-0.5 shrink-0">

                                        <button type="button" disabled={isFirst} onClick={() => {

                                          if (isFirst) return;

                                          const currentItems = [...allItems];

                                          [currentItems[sIdx - 1], currentItems[sIdx]] = [currentItems[sIdx], currentItems[sIdx - 1]];

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }} className={`p-1 rounded border border-slate-200 ${isFirst ? 'opacity-30 cursor-not-allowed bg-slate-50 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer'}`} title="Move Up">

                                          <MoveUp className="w-3 h-3" />

                                        </button>

                                        <button type="button" disabled={isLast} onClick={() => {

                                          if (isLast) return;

                                          const currentItems = [...allItems];

                                          [currentItems[sIdx + 1], currentItems[sIdx]] = [currentItems[sIdx], currentItems[sIdx + 1]];

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }} className={`p-1 rounded border border-slate-200 ${isLast ? 'opacity-30 cursor-not-allowed bg-slate-50 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer'}`} title="Move Down">

                                          <MoveDown className="w-3 h-3" />

                                        </button>

                                      </div>

                                      <div className="grid grid-cols-[1fr_2fr] gap-2 flex-1 min-w-0">

                                        <input type="text" value={stat.value || ''} placeholder="Value (e.g. 25+)" onChange={(e) => {

                                          const currentItems = [...allItems];

                                          currentItems[sIdx] = { ...currentItems[sIdx], value: e.target.value };

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }} className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold" />

                                        <input type="text" value={stat.label || ''} placeholder="Label (e.g. Years Serving UK)" onChange={(e) => {

                                          const currentItems = [...allItems];

                                          currentItems[sIdx] = { ...currentItems[sIdx], label: e.target.value };

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }} className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />

                                      </div>

                                      <button type="button" onClick={() => {

                                        updateSectionData(sec.id, 'items', allItems.filter((_: any, itemIndex: number) => itemIndex !== sIdx));

                                      }} className="p-1.5 bg-red-50 hover:bg-red-100 text-red rounded-lg border border-red-200 cursor-pointer flex items-center justify-center shrink-0" title="Remove KPI">

                                        <Trash2 className="w-3.5 h-3.5" />

                                      </button>

                                    </div>

                                  );

                                })}

                              </div>

                            )}



                            {sec.type === 'Banner 4 Grids' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2.5">

                                <div className="flex items-center justify-between">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">Banner 4 Grids (Icon &amp; Title)</span>

                                  <button type="button" onClick={() => {

                                    const currentItems = Array.isArray(sec.data?.items) ? [...sec.data.items] : [];

                                    currentItems.push({ icon: 'Star', title: 'NEW FEATURE' });

                                    updateSectionData(sec.id, 'items', currentItems);

                                  }} className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer hover:bg-white hover:text-primary">

                                    + Add Grid Item

                                  </button>

                                </div>

                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">

                                  Section placement

                                  <select
                                    value={sec.data?.placement === 'overlap' || sec.data?.placement === 'inline' ? sec.data.placement : 'auto'}
                                    onChange={(e) => updateSectionData(sec.id, 'placement', e.target.value)}
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                                  >
                                    <option value="auto">Automatic (overlap home banner; inline on inner pages)</option>
                                    <option value="inline">Inline (normal section; no negative top margin)</option>
                                    <option value="overlap">Overlap previous banner</option>
                                  </select>
                                </label>

                                <p className="m-0 text-[11px] text-gray-500">Move this section with the page section arrows. Cards display two per row on mobile and four per row on desktop.</p>

                                {(Array.isArray(sec.data?.items) ? sec.data.items : []).map((stat: any, sIdx: number, allItems: any[]) => {

                                  const isFirst = sIdx === 0;

                                  const isLast = sIdx === allItems.length - 1;

                                  return (

                                    <div key={sIdx} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">

                                      <div className="flex flex-col gap-0.5 shrink-0">

                                        <button type="button" disabled={isFirst} onClick={() => { if (isFirst) return; const currentItems = [...allItems];[currentItems[sIdx - 1], currentItems[sIdx]] = [currentItems[sIdx], currentItems[sIdx - 1]]; updateSectionData(sec.id, 'items', currentItems); }} className={`p-1 rounded border border-slate-200 ${isFirst ? 'opacity-30 cursor-not-allowed bg-slate-50 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer'}`} title="Move Up"><MoveUp className="w-3 h-3" /></button>

                                        <button type="button" disabled={isLast} onClick={() => { if (isLast) return; const currentItems = [...allItems];[currentItems[sIdx + 1], currentItems[sIdx]] = [currentItems[sIdx], currentItems[sIdx + 1]]; updateSectionData(sec.id, 'items', currentItems); }} className={`p-1 rounded border border-slate-200 ${isLast ? 'opacity-30 cursor-not-allowed bg-slate-50 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer'}`} title="Move Down"><MoveDown className="w-3 h-3" /></button>

                                      </div>

                                      <div className="grid grid-cols-[1fr_2fr] gap-2 flex-1 min-w-0">

                                        <input type="text" value={stat.icon || ''} placeholder="Lucide Icon Name (e.g. Shield)" onChange={(e) => { const currentItems = [...allItems]; currentItems[sIdx] = { ...currentItems[sIdx], icon: e.target.value }; updateSectionData(sec.id, 'items', currentItems); }} className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold" />

                                        <input type="text" value={stat.title || ''} placeholder="Title (e.g. ATOL PROTECTED)" onChange={(e) => { const currentItems = [...allItems]; currentItems[sIdx] = { ...currentItems[sIdx], title: e.target.value }; updateSectionData(sec.id, 'items', currentItems); }} className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs" />

                                      </div>

                                      <button type="button" onClick={() => updateSectionData(sec.id, 'items', allItems.filter((_: any, itemIndex: number) => itemIndex !== sIdx))} className="p-1.5 bg-red-50 hover:bg-red-100 text-red rounded-lg border border-red-200 cursor-pointer flex items-center justify-center shrink-0" title="Remove grid item"><Trash2 className="w-3.5 h-3.5" /></button>

                                    </div>

                                  );

                                })}

                              </div>

                            )}



                            {(sec.type === 'Image+Text' || sec.type === 'Intro (Text + Image)' || sec.type === 'Why Choose Us') && (

                              <div className="flex flex-col gap-3.5 mt-1">

                                {/* Image Uploader Component */}

                                <div>

                                  <label className="block text-[11px] font-bold text-gray-500 mb-1.5">

                                    🖼 SECTION IMAGE UPLOADER

                                  </label>

                                  <ImageUploadWidget

                                    value={sec.data?.image || ''}

                                    onChange={(url) => updateSectionData(sec.id, 'image', url)}

                                    subfolder="sections"

                                  />

                                </div>



                                {/* Rich Text & Features Checklist Editor */}

                                <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2.5">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    📝 Right Section Rich Text & Checklist Items

                                  </span>



                                  <div>

                                    <label className="block text-[10px] font-bold text-gray-500 mb-0.5">SUBHEADING</label>

                                    <input

                                      type="text"

                                      value={sec.data?.subheading || 'Common Travel Needs We Solve'}

                                      onChange={(e) => updateSectionData(sec.id, 'subheading', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"

                                    />

                                  </div>



                                  <div>

                                    <label className="block text-[10px] font-bold text-gray-500 mb-0.5">CHECKLIST FEATURES (One per line)</label>

                                    <textarea

                                      rows={5}

                                      value={Array.isArray(sec.data?.features) ? sec.data.features.join('\n') : (sec.data?.features || [

                                        "Securing all types of Saudi visas quickly.",

                                        "Coordinating family or group Hajj packages.",

                                        "Last-minute airline ticket changes or cancellations.",

                                        "5-Star Accommodations near the Haram.",

                                        "Managing itineraries with multiple destinations.",

                                        "Handling urgent travel during peak seasons."

                                      ].join('\n'))}

                                      onChange={(e) => {

                                        const lines = e.target.value.split('\n');

                                        updateSectionData(sec.id, 'features', lines);

                                      }}

                                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-sans"

                                    />

                                  </div>

                                </div>

                              </div>

                            )}



                            {sec.type === 'Who We Are' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                  {[

                                    ['eyebrow', 'EYEBROW'],

                                    ['title', 'TITLE (HTML supported)'],

                                    ['description1', 'DESCRIPTION'],

                                    ['featuresTitle', 'FEATURES HEADING'],

                                  ].map(([field, label]) => (

                                    <label key={field} className={field === 'description1' ? 'md:col-span-2' : ''}>

                                      <span className="block text-[10px] font-bold text-slate-600 mb-0.5">{label}</span>

                                      {field === 'description1' ? (

                                        <textarea

                                          rows={3}

                                          value={sec.data?.[field] || ''}

                                          onChange={(e) => updateSectionData(sec.id, field, e.target.value)}

                                          className="w-full text-xs p-2 border border-slate-200 rounded-lg outline-none focus:border-primary"

                                        />

                                      ) : (

                                        <input

                                          type="text"

                                          value={sec.data?.[field] || ''}

                                          onChange={(e) => updateSectionData(sec.id, field, e.target.value)}

                                          className="w-full text-xs p-2 border border-slate-200 rounded-lg outline-none focus:border-primary"

                                        />

                                      )}

                                    </label>

                                  ))}

                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">LEFT IMAGE</label>

                                    <ImageUploadWidget

                                      value={sec.data?.image || ''}

                                      onChange={(url) => updateSectionData(sec.id, 'image', url)}

                                      subfolder="sections"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">SECTION BACKGROUND IMAGE</label>

                                    <ImageUploadWidget

                                      value={sec.data?.backgroundImage || ''}

                                      onChange={(url) => updateSectionData(sec.id, 'backgroundImage', url)}

                                      subfolder="sections"

                                    />

                                  </div>



                                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col gap-2.5 mt-2">

                                    <div className="flex items-center justify-between">

                                      <span className="text-[11px] font-extrabold text-primary uppercase">📊 KPI Stat Items (Value & Label)</span>

                                      <button

                                        type="button"

                                        onClick={() => {

                                          const currentItems = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [

                                            { value: '25+', label: 'Years Serving UK' },

                                            { value: '10,000+', label: 'Pilgrims Guided' },

                                            { value: '5★', label: 'Hotels, Every Package' }

                                          ])];

                                          currentItems.push({ value: '100%', label: 'Client Satisfaction' });

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }}

                                        className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer hover:bg-white hover:text-primary"

                                      >

                                        + Add New KPI

                                      </button>

                                    </div>

                                    {(Array.isArray(sec.data?.items) ? sec.data.items : [

                                      { value: '25+', label: 'Years Serving UK' },

                                      { value: '10,000+', label: 'Pilgrims Guided' },

                                      { value: '5★', label: 'Hotels, Every Package' }

                                    ]).map((stat: any, sIdx: number, arr: any[]) => {

                                      const isFirst = sIdx === 0;

                                      const isLast = sIdx === arr.length - 1;



                                      return (

                                        <div key={sIdx} className="flex items-center gap-2 bg-white p-2 rounded-lg border border-slate-200">

                                          {/* Reorder Buttons */}

                                          <div className="flex flex-col gap-0.5 shrink-0">

                                            <button

                                              type="button"

                                              disabled={isFirst}

                                              onClick={() => {

                                                if (isFirst) return;

                                                const currentItems = [...arr];

                                                const temp = currentItems[sIdx - 1];

                                                currentItems[sIdx - 1] = currentItems[sIdx];

                                                currentItems[sIdx] = temp;

                                                updateSectionData(sec.id, 'items', currentItems);

                                              }}

                                              className={`p-1 rounded border border-slate-200 flex items-center justify-center transition-colors ${isFirst ? 'opacity-30 cursor-not-allowed bg-slate-50 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer shadow-2xs'

                                                }`}

                                              title="Move Up"

                                            >

                                              <MoveUp className="w-3 h-3" />

                                            </button>

                                            <button

                                              type="button"

                                              disabled={isLast}

                                              onClick={() => {

                                                if (isLast) return;

                                                const currentItems = [...arr];

                                                const temp = currentItems[sIdx + 1];

                                                currentItems[sIdx + 1] = currentItems[sIdx];

                                                currentItems[sIdx] = temp;

                                                updateSectionData(sec.id, 'items', currentItems);

                                              }}

                                              className={`p-1 rounded border border-slate-200 flex items-center justify-center transition-colors ${isLast ? 'opacity-30 cursor-not-allowed bg-slate-50 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer shadow-2xs'

                                                }`}

                                              title="Move Down"

                                            >

                                              <MoveDown className="w-3 h-3" />

                                            </button>

                                          </div>



                                          <div className="grid grid-cols-[1fr_2fr] gap-2 flex-1 min-w-0">

                                            <input

                                              type="text"

                                              value={stat.value || ''}

                                              placeholder="Value (e.g. 25+)"

                                              onChange={(e) => {

                                                const currentItems = [...arr];

                                                currentItems[sIdx] = { ...currentItems[sIdx], value: e.target.value };

                                                updateSectionData(sec.id, 'items', currentItems);

                                              }}

                                              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"

                                            />

                                            <input

                                              type="text"

                                              value={stat.label || ''}

                                              placeholder="Label (e.g. Years Serving UK)"

                                              onChange={(e) => {

                                                const currentItems = [...arr];

                                                currentItems[sIdx] = { ...currentItems[sIdx], label: e.target.value };

                                                updateSectionData(sec.id, 'items', currentItems);

                                              }}

                                              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"

                                            />

                                          </div>



                                          {/* Delete button */}

                                          <button

                                            type="button"

                                            onClick={() => {

                                              const currentItems = [...arr];

                                              currentItems.splice(sIdx, 1);

                                              updateSectionData(sec.id, 'items', currentItems);

                                            }}

                                            className="p-1.5 bg-red-50 hover:bg-red-100 text-red rounded-lg border border-red-200 cursor-pointer flex items-center justify-center transition-colors shrink-0"

                                            title="Remove KPI"

                                          >

                                            <Trash2 className="w-3.5 h-3.5" />

                                          </button>

                                        </div>

                                      );

                                    })}

                                  </div>

                                </div>

                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col gap-2.5">

                                  <div className="flex items-center justify-between">

                                    <span className="text-[11px] font-extrabold text-primary uppercase">✨ Feature Items</span>

                                    <button

                                      type="button"

                                      onClick={() => {

                                        const features = Array.isArray(sec.data?.features) ? [...sec.data.features] : [];

                                        features.push({ title: 'New Feature', description: 'Feature description', icon: 'shield' });

                                        updateSectionData(sec.id, 'features', features);

                                      }}

                                      className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer hover:bg-red"

                                    >

                                      + Add Feature

                                    </button>

                                  </div>

                                  {(Array.isArray(sec.data?.features) ? sec.data.features : []).map((feature: any, fIdx: number, arr: any[]) => (

                                    <div key={fIdx} className="grid grid-cols-1 md:grid-cols-[110px_1fr_1fr_auto] gap-2 items-center bg-white p-2 rounded-lg border border-slate-200">

                                      <input

                                        type="text"

                                        value={feature.icon || ''}

                                        placeholder="Icon"

                                        onChange={(e) => {

                                          const features = [...arr];

                                          features[fIdx] = { ...features[fIdx], icon: e.target.value };

                                          updateSectionData(sec.id, 'features', features);

                                        }}

                                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs"

                                      />

                                      <input

                                        type="text"

                                        value={feature.title || ''}

                                        placeholder="Feature title"

                                        onChange={(e) => {

                                          const features = [...arr];

                                          features[fIdx] = { ...features[fIdx], title: e.target.value };

                                          updateSectionData(sec.id, 'features', features);

                                        }}

                                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-bold"

                                      />

                                      <input

                                        type="text"

                                        value={feature.description || ''}

                                        placeholder="Feature description"

                                        onChange={(e) => {

                                          const features = [...arr];

                                          features[fIdx] = { ...features[fIdx], description: e.target.value };

                                          updateSectionData(sec.id, 'features', features);

                                        }}

                                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs"

                                      />

                                      <button

                                        type="button"

                                        onClick={() => updateSectionData(sec.id, 'features', arr.filter((_, index) => index !== fIdx))}

                                        className="p-1.5 bg-red-50 text-red rounded border border-red-200 cursor-pointer"

                                        title="Remove feature"

                                      >

                                        <Trash2 className="w-3.5 h-3.5" />

                                      </button>

                                    </div>

                                  ))}

                                </div>

                              </div>

                            )}



                            {sec.type === 'What We Provide' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                  {[

                                    ['eyebrow', 'EYEBROW'],

                                    ['title', 'TITLE (HTML supported)'],

                                    ['description', 'DESCRIPTION'],

                                    ['badgeTitle', 'IMAGE BADGE TITLE'],

                                    ['badgeSubtitle', 'IMAGE BADGE SUBTITLE'],

                                    ['decorativeText', 'DECORATIVE TEXT (use a new line for line breaks)'],

                                  ].map(([field, label]) => (

                                    <label key={field} className={field === 'description' || field === 'decorativeText' ? 'md:col-span-2' : ''}>

                                      <span className="block text-[10px] font-bold text-slate-600 mb-0.5">{label}</span>

                                      {field === 'description' || field === 'decorativeText' ? (

                                        <textarea

                                          rows={field === 'description' ? 3 : 2}

                                          value={sec.data?.[field] || ''}

                                          onChange={(e) => updateSectionData(sec.id, field, e.target.value)}

                                          className="w-full text-xs p-2 border border-slate-200 rounded-lg outline-none focus:border-primary"

                                        />

                                      ) : (

                                        <input

                                          type="text"

                                          value={sec.data?.[field] || ''}

                                          onChange={(e) => updateSectionData(sec.id, field, e.target.value)}

                                          className="w-full text-xs p-2 border border-slate-200 rounded-lg outline-none focus:border-primary"

                                        />

                                      )}

                                    </label>

                                  ))}

                                </div>



                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">LEFT IMAGE</label>

                                    <ImageUploadWidget

                                      value={sec.data?.image || ''}

                                      onChange={(url) => updateSectionData(sec.id, 'image', url)}

                                      subfolder="sections"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">SECTION BACKGROUND IMAGE</label>

                                    <ImageUploadWidget

                                      value={sec.data?.backgroundImage || ''}

                                      onChange={(url) => updateSectionData(sec.id, 'backgroundImage', url)}

                                      subfolder="sections"

                                    />

                                  </div>

                                </div>

                                {/* VIDEO (CLICK-TO-PLAY) */}
                                <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 flex flex-col gap-2">

                                  <div className="flex items-center justify-between gap-2">

                                    <span className="text-[11px] font-extrabold text-primary uppercase">Video (Click-to-Play)</span>

                                    {sec.data?.videoUrl ? (

                                      <button onClick={() => { updateSectionData(sec.id, 'videoUrl', ''); updateSectionData(sec.id, 'videoPoster', ''); }} type="button" title="Remove video" aria-label="Remove video" className="text-red-500 hover:bg-red-50 border border-red-200 rounded-md p-2 cursor-pointer"><Trash2 className="h-4 w-4" /></button>

                                    ) : null}

                                  </div>

                                  <label className="block">

                                    <span className="block text-[10px] font-bold text-slate-600 mb-0.5">VIDEO URL (YOUTUBE / LIVE / VIMEO / MP4)</span>

                                    <input type="text" value={sec.data?.videoUrl || ''} onChange={(e) => updateSectionData(sec.id, 'videoUrl', e.target.value)} placeholder="https://www.youtube.com/watch?v=…  ·  https://youtu.be/…  ·  YouTube live URL  ·  Vimeo  ·  .mp4" className="w-full text-xs p-2 border border-slate-200 rounded-lg outline-none focus:border-primary" />

                                  </label>

                                  <p className="text-[10px] text-gray-500 leading-4">Visitors see the poster image (no black borders) and the video plays inline on your site when they click the card. Supports YouTube watch/shorts/live links, Vimeo links, direct .mp4/.webm files, or any raw embed URL. Leave empty to show the plain image.</p>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                    <div>

                                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">VIDEO POSTER / THUMBNAIL</label>

                                      <ImageUploadWidget value={sec.data?.videoPoster || ''} onChange={(url) => updateSectionData(sec.id, 'videoPoster', url)} subfolder="sections" />

                                      <button onClick={() => { const ytId = getYouTubeVideoId(String(sec.data?.videoUrl || '')); if (ytId) updateSectionData(sec.id, 'videoPoster', `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`); }} disabled={!getYouTubeVideoId(String(sec.data?.videoUrl || ''))} className={`mt-1 text-[10px] font-bold rounded-md px-2 py-1 border cursor-pointer ${getYouTubeVideoId(String(sec.data?.videoUrl || '')) ? 'bg-primary text-white border-primary' : 'bg-white text-gray-500 border-slate-200 cursor-not-allowed'}`}>Use YouTube Thumbnail</button>

                                      <p className="text-[10px] text-gray-500 mt-1">Leave empty to auto-use the video's own YouTube thumbnail (or the LEFT IMAGE for non-YouTube videos).</p>

                                    </div>

                                    <div>

                                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">VIDEO FIT (WHILE PLAYING)</label>

                                      <select value={sec.data?.videoFit || 'cover'} onChange={(e) => updateSectionData(sec.id, 'videoFit', e.target.value)} className="w-full text-xs p-2 border border-slate-200 rounded-lg outline-none focus:border-primary bg-white">

                                        <option value="cover">Cover — fill the card, hide black borders (slight crop)</option>

                                        <option value="contain">Contain — show the full video frame (bars may appear)</option>

                                      </select>

                                      <p className="text-[10px] text-gray-500 mt-1">The badge title/subtitle above is reused as the play-button label on the card.</p>

                                    </div>

                                  </div>

                                </div>

                                <div className="flex justify-between items-center mt-2">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    Numbered Features

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentItems = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [])];

                                      currentItems.push({ num: `0${currentItems.length + 1}`, title: 'New Feature', description: 'Description' });

                                      updateSectionData(sec.id, 'items', currentItems);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Feature

                                  </button>

                                </div>

                                <div className="flex flex-col gap-2">

                                  {sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.map((item: any, iIdx: number) => (

                                    <div key={iIdx} className="relative bg-slate-50 border border-slate-200 p-2.5 rounded-lg group">

                                      <button

                                        onClick={() => {

                                          const currentItems = [...(sec.data?.items || [])];

                                          currentItems.splice(iIdx, 1);

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }}

                                        className="absolute top-2 right-2 text-red-500 hover:bg-red-50 w-6 h-6 flex items-center justify-center rounded-md border-none cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"

                                      >

                                        ✕

                                      </button>

                                      <div className="grid grid-cols-12 gap-2">

                                        <div className="col-span-2">

                                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">NUMBER</label>

                                          <input

                                            type="text"

                                            value={item.num || ''}

                                            onChange={(e) => {

                                              const currentItems = [...(sec.data?.items || [])];

                                              currentItems[iIdx] = { ...currentItems[iIdx], num: e.target.value };

                                              updateSectionData(sec.id, 'items', currentItems);

                                            }}

                                            className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                          />

                                        </div>

                                        <div className="col-span-10">

                                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">TITLE</label>

                                          <input

                                            type="text"

                                            value={item.title || ''}

                                            onChange={(e) => {

                                              const currentItems = [...(sec.data?.items || [])];

                                              currentItems[iIdx] = { ...currentItems[iIdx], title: e.target.value };

                                              updateSectionData(sec.id, 'items', currentItems);

                                            }}

                                            className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                          />

                                        </div>

                                      </div>

                                      <div className="mt-2">

                                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">DESCRIPTION</label>

                                        <input

                                          type="text"

                                          value={item.description || ''}

                                          onChange={(e) => {

                                            const currentItems = [...(sec.data?.items || [])];

                                            currentItems[iIdx] = { ...currentItems[iIdx], description: e.target.value };

                                            updateSectionData(sec.id, 'items', currentItems);

                                          }}

                                          className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                        />

                                      </div>

                                    </div>

                                  ))}

                                </div>

                              </div>

                            )}



                            {sec.type === 'Travel Services' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    Travel Services Grid

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentItems = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [])];

                                      currentItems.push({ icon: 'star', title: 'New Service', description: 'Description', link: '#' });

                                      updateSectionData(sec.id, 'items', currentItems);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Service

                                  </button>

                                </div>

                                <div className="flex flex-col gap-2">

                                  {sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.map((item: any, iIdx: number) => (

                                    <div key={iIdx} className="relative bg-slate-50 border border-slate-200 p-2.5 rounded-lg group">

                                      <button

                                        onClick={() => {

                                          const currentItems = [...(sec.data?.items || [])];

                                          currentItems.splice(iIdx, 1);

                                          updateSectionData(sec.id, 'items', currentItems);

                                        }}

                                        className="absolute top-2 right-2 text-red-500 hover:bg-red-50 w-6 h-6 flex items-center justify-center rounded-md border-none cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"

                                      >

                                        ✕

                                      </button>

                                      <div className="grid grid-cols-12 gap-2">

                                        <div className="col-span-3">

                                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">ICON (LUCIDE)</label>

                                          <input

                                            type="text"

                                            value={item.icon || ''}

                                            onChange={(e) => {

                                              const currentItems = [...(sec.data?.items || [])];

                                              currentItems[iIdx] = { ...currentItems[iIdx], icon: e.target.value };

                                              updateSectionData(sec.id, 'items', currentItems);

                                            }}

                                            className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                            placeholder="e.g. Star, Plane"

                                          />

                                        </div>

                                        <div className="col-span-5">

                                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">TITLE</label>

                                          <input

                                            type="text"

                                            value={item.title || ''}

                                            onChange={(e) => {

                                              const currentItems = [...(sec.data?.items || [])];

                                              currentItems[iIdx] = { ...currentItems[iIdx], title: e.target.value };

                                              updateSectionData(sec.id, 'items', currentItems);

                                            }}

                                            className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                          />

                                        </div>

                                        <div className="col-span-4">

                                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">LINK</label>

                                          <input

                                            type="text"

                                            value={item.link || ''}

                                            onChange={(e) => {

                                              const currentItems = [...(sec.data?.items || [])];

                                              currentItems[iIdx] = { ...currentItems[iIdx], link: e.target.value };

                                              updateSectionData(sec.id, 'items', currentItems);

                                            }}

                                            className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                          />

                                        </div>

                                      </div>

                                      <div className="mt-2">

                                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">DESCRIPTION</label>

                                        <input

                                          type="text"

                                          value={item.description || ''}

                                          onChange={(e) => {

                                            const currentItems = [...(sec.data?.items || [])];

                                            currentItems[iIdx] = { ...currentItems[iIdx], description: e.target.value };

                                            updateSectionData(sec.id, 'items', currentItems);

                                          }}

                                          className="w-full text-[11px] p-1.5 border border-slate-200 rounded outline-none"

                                        />

                                      </div>

                                    </div>

                                  ))}

                                </div>

                              </div>

                            )}



                            {(sec.type === 'Umrah Packages' || sec.type === 'Hajj Packages' || sec.type === 'Umrah Packages Grid' || sec.type === 'Packages Grid' || sec.type === 'Upcoming Umrah Packages' || sec.type === 'Upcoming Hajj Packages') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center pb-2 border-b border-slate-200">

                                  <span className="text-xs font-extrabold text-primary uppercase">

                                    {sectionPackageType(sec.type, slug) === 'hajj' ? '🕌 Hajj' : '🕋 Umrah'} Packages Selector

                                  </span>

                                </div>



                                <div className="text-[11px] text-white mb-2">

                                  Select a category first — all packages in that category will appear. Pick one to add it, or use "Add all". Drag and drop to reorder.

                                </div>



                                <div className="flex flex-col gap-2">

                                  {/* Category dropdown: pick a category to reveal all packages in it */}

                                  <select

                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-primary bg-slate-50"

                                    value={(selectedCategoryBySection[sec.id] ?? String(sec.data?.categoryId ?? ''))}

                                    onChange={(e) => { setSelectedCategoryBySection((prev) => ({ ...prev, [sec.id]: e.target.value })); updateSectionData(sec.id, 'categoryId', e.target.value); }}

                                  >

                                    <option value="">+ Select a category to view packages</option>

                                    <option value="all">All packages</option>

                                    <option value="none">Uncategorised packages</option>

                                    {packageCategories

                                      .filter(c => c.type === sectionPackageType(sec.type, slug))

                                      .map(c => (

                                        <option key={c.id} value={String(c.id)}>

                                          {c.name} ({allPackages.filter(p => p.type === sectionPackageType(sec.type, slug) && Number(p.categoryId) === c.id).length} {allPackages.filter(p => p.type === sectionPackageType(sec.type, slug) && Number(p.categoryId) === c.id).length === 1 ? 'package' : 'packages'})

                                        </option>

                                      ))

                                    }

                                  </select>

                                  {/* Packages belonging to the selected category */}

                                  <select

                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-primary bg-slate-50"

                                    disabled={!(selectedCategoryBySection[sec.id] ?? String(sec.data?.categoryId ?? ''))}

                                    onChange={(e) => {

                                      if (!e.target.value) return;

                                      const currentIds = sec.data?.packageIds || [];

                                      const available = filterPackagesForCategory(sec.type, (selectedCategoryBySection[sec.id] ?? String(sec.data?.categoryId ?? '')), allPackages, slug).filter(p => !currentIds.includes(p.id));

                                      if (e.target.value === '__add_all__') {

                                        if (available.length > 0) {

                                          updateSectionData(sec.id, 'packageIds', [...currentIds, ...available.map(p => p.id)]);

                                        }

                                      } else {

                                        const pkgId = Number(e.target.value);

                                        if (!currentIds.includes(pkgId)) {

                                          updateSectionData(sec.id, 'packageIds', [...currentIds, pkgId]);

                                        }

                                      }

                                      e.target.value = ""; // Reset dropdown

                                    }}

                                  >

                                    <option value="">+ Select a package to add</option>

                                    {(selectedCategoryBySection[sec.id] ?? String(sec.data?.categoryId ?? '')) ? (

                                      <option value="__add_all__">

                                        + Add all {filterPackagesForCategory(sec.type, (selectedCategoryBySection[sec.id] ?? String(sec.data?.categoryId ?? '')), allPackages, slug).filter(p => !(sec.data?.packageIds || []).includes(p.id)).length} packages from this category

                                      </option>

                                    ) : null}

                                    {filterPackagesForCategory(sec.type, (selectedCategoryBySection[sec.id] ?? String(sec.data?.categoryId ?? '')), allPackages, slug)

                                      .filter(p => !(sec.data?.packageIds || []).includes(p.id))

                                      .map(p => (

                                        <option key={p.id} value={p.id}>

                                          {p.title}

                                        </option>

                                      ))

                                    }

                                  </select>

                                </div>



                                <div className="flex flex-col gap-2 mt-2">

                                  {(sec.data?.packageIds || []).map((id: number, idx: number) => {

                                    const pkg = allPackages.find(p => p.id === id);

                                    if (!pkg) return null;



                                    return (

                                      <div

                                        key={id}

                                        draggable

                                        onDragStart={(e) => {

                                          setDraggedPackageIdx(idx);

                                          e.dataTransfer.effectAllowed = 'move';

                                        }}

                                        onDragOver={(e) => {

                                          e.preventDefault();

                                          if (draggedPackageIdx === null || draggedPackageIdx === idx) return;

                                          const newIds = [...(sec.data?.packageIds || [])];

                                          const item = newIds.splice(draggedPackageIdx, 1)[0];

                                          newIds.splice(idx, 0, item);

                                          updateSectionData(sec.id, 'packageIds', newIds);

                                          setDraggedPackageIdx(idx);

                                        }}

                                        onDragEnd={() => setDraggedPackageIdx(null)}

                                        className={`flex items-center gap-3 p-3 bg-white border rounded-lg cursor-grab active:cursor-grabbing transition-colors ${draggedPackageIdx === idx ? 'border-primary shadow-md z-10' : 'border-slate-200 hover:border-slate-300 shadow-2xs'}`}

                                      >

                                        <div className="text-slate-300 cursor-grab">

                                          {/* Grip icon */}

                                          <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor">

                                            <circle cx="2" cy="2" r="2" />

                                            <circle cx="2" cy="8" r="2" />

                                            <circle cx="2" cy="14" r="2" />

                                            <circle cx="10" cy="2" r="2" />

                                            <circle cx="10" cy="8" r="2" />

                                            <circle cx="10" cy="14" r="2" />

                                          </svg>

                                        </div>

                                        <div className="flex-1 overflow-hidden">

                                          <div className="text-xs font-bold text-slate-800 truncate">{pkg.title}</div>

                                          <div className="text-[10px] text-gray-500 truncate">

                                            £{pkg.startingPrice} • {formatTravelMonth(pkg.month) || pkg.month}

                                          </div>

                                        </div>

                                        <button

                                          onClick={(e) => {

                                            e.preventDefault();

                                            const newIds = (sec.data?.packageIds || []).filter((pid: number) => pid !== id);

                                            updateSectionData(sec.id, 'packageIds', newIds);

                                          }}

                                          className="flex-shrink-0 bg-red-50 text-red hover:bg-red-100 p-1.5 rounded-md transition-colors"

                                          title="Remove Package"

                                        >

                                          <Trash2 className="w-3.5 h-3.5" />

                                        </button>

                                      </div>

                                    );

                                  })}

                                  {(sec.data?.packageIds || []).length === 0 && (

                                    <div className="text-xs text-center text-gray-500 p-4 border border-dashed border-slate-200 rounded-lg">

                                      No packages added yet. Select from the dropdown above.

                                    </div>

                                  )}

                                </div>

                              </div>

                            )}

                            {sec.type === 'Hajj Packages' && (
                              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 mt-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-primary uppercase tracking-wider">
                                    ⇄ Hajj Packages Slider Settings
                                  </span>
                                  <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                                    Active only when 5+ packages are displayed
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                  <div>
                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
                                      Slides Per Step (Optional)
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={4}
                                      value={sec.data?.slidesToScroll ?? 1}
                                      onChange={(e) =>
                                        updateSectionData(
                                          sec.id,
                                          'slidesToScroll',
                                          Math.max(1, Math.min(4, Math.round(Number(e.target.value) || 1)))
                                        )
                                      }
                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
                                      Slider Speed (ms)
                                    </label>
                                    <input
                                      type="number"
                                      min={100}
                                      max={10000}
                                      step={50}
                                      value={sec.data?.sliderSpeedMs ?? 500}
                                      onChange={(e) =>
                                        updateSectionData(
                                          sec.id,
                                          'sliderSpeedMs',
                                          Math.max(100, Math.min(10000, Math.round(Number(e.target.value) || 500)))
                                        )
                                      }
                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">
                                      Slider Delay (ms)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={10000}
                                      step={500}
                                      value={sec.data?.sliderDelayMs ?? 4000}
                                      onChange={(e) =>
                                        updateSectionData(
                                          sec.id,
                                          'sliderDelayMs',
                                          Math.max(0, Math.min(10000, Math.round(Number(e.target.value) || 0)))
                                        )
                                      }
                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"
                                    />
                                  </div>
                                  <div className="flex flex-col justify-end">
                                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={sec.data?.sliderLoop !== false}
                                        onChange={(e) => updateSectionData(sec.id, 'sliderLoop', e.target.checked)}
                                        className="rounded border-slate-300 text-primary focus:ring-primary"
                                      />
                                      Enable Loop
                                    </label>
                                  </div>
                                </div>
                                <p className="text-[10px] text-gray-500 m-0">
                                  When 1–4 packages are displayed, slider, loop, and arrows are automatically disabled. Set Slider Delay to <strong>0</strong> to disable auto-sliding.
                                </p>
                              </div>
                            )}

                            {(sec.type === 'Sold Out Hajj Packages' || sec.type === 'Sold Out Umrah Packages') && (
                              <div className="mt-2 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                                <h4 className="m-0 text-xs font-bold uppercase text-amber-900">Sold Out Badge Image</h4>
                                <p className="m-0 text-xs text-slate-700">
                                  Upload a transparent PNG or JPG/JPEG stamp. This badge appears over every sold-out package image in this section.
                                  Packages are selected automatically by status and type. No manual package selection is needed.
                                </p>
                                {sec.data?.badgeImage && (
                                  <div className="flex items-center gap-3">
                                    <div className="flex h-24 w-40 items-center justify-center overflow-hidden rounded-lg bg-slate-700 p-2">
                                      <img src={sec.data.badgeImage} alt="Selected sold out badge" className="max-h-full max-w-full object-contain" />
                                    </div>
                                    <button type="button" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700" onClick={() => updateSectionData(sec.id, 'badgeImage', '')}>Remove Badge</button>
                                  </div>
                                )}
                                <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white">
                                  <Upload className="h-4 w-4" /> {sec.data?.badgeImage ? 'Replace Badge' : 'Upload Badge (PNG / JPG / JPEG)'}
                                  <input type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" className="sr-only" onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    const extensionOk = /\.(png|jpe?g)$/i.test(file.name);
                                    if (!extensionOk || !['image/png', 'image/jpeg'].includes(file.type)) {
                                      alert('Please choose a PNG, JPG, or JPEG image.');
                                      return;
                                    }
                                    if (file.size > 10 * 1024 * 1024) {
                                      alert('Badge image must be smaller than 10 MB.');
                                      return;
                                    }
                                    const url = await uploadFile(file, 'badges');
                                    if (url) updateSectionData(sec.id, 'badgeImage', url);
                                  }} />
                                </label>
                                <p className="m-0 text-[11px] text-slate-600">Without an uploaded image, the card displays a built-in SOLD OUT stamp. Save the page after uploading the badge.</p>
                              </div>
                            )}

                            {sec.type === 'Sold Out Packages' && (
                              <div className="mt-1 rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col gap-3">
                                <div className="text-xs font-extrabold text-red-800 uppercase">Sold Out Packages: Two-Stage Filter</div>
                                <label className="text-xs text-slate-700 font-bold">1. Choose sold-out package type</label>
                                <select className="border border-red-200 bg-white rounded-lg p-2 text-xs" value={sec.data?.packageType || 'all'}
                                  onChange={(e) => {
                                    updateSectionData(sec.id, 'packageType', e.target.value);
                                    updateSectionData(sec.id, 'packageIds', []);
                                  }}>
                                  <option value="all">All sold-out packages</option>
                                  <option value="hajj">Hajj sold-out packages</option>
                                  <option value="umrah">Umrah sold-out packages</option>
                                  <option value="destinations">Destinations sold-out packages</option>
                                </select>
                                <label className="text-xs text-slate-700 font-bold">2. Choose packages from the selected type</label>
                                <select className="border border-red-200 bg-white rounded-lg p-2 text-xs"
                                  value=""
                                  onChange={(e) => {
                                    const id = e.target.value;
                                    if (!id) return;
                                    const selected = (sec.data?.packageIds || []).map(String);
                                    if (!selected.includes(id)) updateSectionData(sec.id, 'packageIds', [...selected, id]);
                                  }}>
                                  <option value="">+ Select a package to display</option>
                                  {(sec.data?.packageType === 'destinations'
                                    ? soldOutDestinations.filter(d => (d.packageData || d.packagesData?.[0])?.status === 'sold_out').map(d => ({ id: `destination:${d.id}`, title: d.title }))
                                    : allPackages.filter(p => p.status === 'sold_out' && (sec.data?.packageType === 'all' || !sec.data?.packageType || p.type === sec.data?.packageType))
                                  ).filter(p => !(sec.data?.packageIds || []).map(String).includes(String(p.id)))
                                    .map(p => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
                                </select>
                                <p className="text-[11px] text-slate-700 m-0">With no package selected, all sold-out packages in the chosen type appear automatically. Selecting packages creates a curated list.</p>
                                {(sec.data?.packageIds || []).map((id: string | number) => {
                                  const pkg = String(id).startsWith('destination:')
                                    ? soldOutDestinations.find(d => `destination:${d.id}` === String(id))
                                    : allPackages.find(p => String(p.id) === String(id));
                                  if (!pkg) return null;
                                  return <div key={String(id)} className="flex items-center justify-between text-black rounded-lg border border-red-100 bg-white px-3 py-2 text-xs">
                                    <span className="font-semibold">{pkg.title}</span>
                                    <button type="button" className="rounded-lg bg-red-50 p-2 text-red" aria-label="Remove selected package" title="Remove selected package" onClick={() => updateSectionData(sec.id, 'packageIds', (sec.data?.packageIds || []).filter((value: string | number) => String(value) !== String(id)))}><Trash2 className="h-4 w-4" /></button>
                                  </div>;
                                })}
                              </div>
                            )}

                            {sec.type === 'Services Grid' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    ✨ Services Grid Cards (Icon, Title, Subtitle & Description)

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentServices = Array.isArray(sec.data?.items) ? [...sec.data.items] : [];

                                      currentServices.push({ icon: "🌟", title: "New Service Card", subtitle: "Service Subtitle", description: "Service details description..." });

                                      updateSectionData(sec.id, 'items', currentServices);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Service Card

                                  </button>

                                </div>

                                {(!Array.isArray(sec.data?.items) || sec.data.items.length === 0) && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">No service cards saved. Click Add Service Card to create and save one. The frontend will display the section heading until cards are added.</p>}
                                {(Array.isArray(sec.data?.items) ? sec.data.items : []).map((svc: any, sIdx: number, allItems: any[]) => (

                                  <div key={sIdx} className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 flex flex-col gap-2 relative">

                                    <div className="flex justify-between items-center">

                                      <span className="text-[10px] font-extrabold text-gray-500">CARD #{sIdx + 1}</span>

                                      <button

                                        onClick={() => {

                                          const currentServices = [...allItems];

                                          currentServices.splice(sIdx, 1);

                                          updateSectionData(sec.id, 'items', currentServices);

                                        }}

                                        className="border-0 bg-red-100 text-red rounded p-2 text-xs cursor-pointer hover:bg-red-200 transition-colors flex items-center gap-1 font-semibold"

                                        title="Remove Card"

                                      >

                                        <Trash2 className="w-3 h-3" /> Card

                                      </button>

                                    </div>

                                    <div className="grid grid-cols-[50px_1fr] gap-2">

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">ICON</label>

                                        <input

                                          type="text"

                                          value={svc.icon || '✈️'}

                                          onChange={(e) => {

                                            const currentServices = [...allItems];

                                            currentServices[sIdx] = { ...currentServices[sIdx], icon: e.target.value };

                                            updateSectionData(sec.id, 'items', currentServices);

                                          }}

                                          className="w-full p-1.5 rounded-md border border-slate-300 text-sm text-center"

                                        />

                                      </div>

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">CARD TITLE</label>

                                        <input

                                          type="text"

                                          value={svc.title || ''}

                                          onChange={(e) => {

                                            const currentServices = [...allItems];

                                            currentServices[sIdx] = { ...currentServices[sIdx], title: e.target.value };

                                            updateSectionData(sec.id, 'items', currentServices);

                                          }}

                                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"

                                        />

                                      </div>

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">SUBTITLE / TAGLINE</label>

                                      <input

                                        type="text"

                                        value={svc.subtitle || ''}

                                        onChange={(e) => {

                                          const currentServices = [...allItems];

                                          currentServices[sIdx] = { ...currentServices[sIdx], subtitle: e.target.value };

                                          updateSectionData(sec.id, 'items', currentServices);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">DESCRIPTION</label>

                                      <textarea

                                        rows={2}

                                        value={svc.description || ''}

                                        onChange={(e) => {

                                          const currentServices = [...allItems];

                                          currentServices[sIdx] = { ...currentServices[sIdx], description: e.target.value };

                                          updateSectionData(sec.id, 'items', currentServices);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-sans"

                                      />

                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}







                            {sec.type === 'Hajj Services Grid' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    🕋 Hajj Services Grid Cards (Icon, Title & Description)

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentItems: any[] = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [])];

                                      currentItems.push({ icon: '⭐', title: 'New Service', description: 'Service description here' });

                                      updateSectionData(sec.id, 'items', currentItems);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Service Card

                                  </button>

                                </div>



                                {/* Section heading fields */}

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pb-3 border-b border-slate-200">

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5 uppercase">Eyebrow Label</label>

                                    <input

                                      type="text"

                                      value={sec.data?.eyebrow || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'eyebrow', e.target.value)}

                                      placeholder="e.g. WHAT IS INCLUDED"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5 uppercase">Section Title (H2)</label>

                                    <input

                                      type="text"

                                      value={sec.data?.title || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}

                                      placeholder="e.g. Hajj 2027 Services"

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5 uppercase">Subtitle / Tagline</label>

                                    <input

                                      type="text"

                                      value={sec.data?.subtitle || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'subtitle', e.target.value)}

                                      placeholder="e.g. From Departure to Return..."

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"

                                    />

                                  </div>

                                </div>



                                {/* Service cards CRUD list */}

                                {((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                  { icon: 'Users', title: 'Pre-Hajj Meet up', description: 'Get to know each other and held a meeting with all Hajjis' },

                                  { icon: 'Handshake', title: 'Meet & Assist', description: 'A dedicated team to assist and guide' },

                                  { icon: 'Utensils', title: 'Buffet Meals', description: 'Segregated full board buffet food' },

                                  { icon: 'IdCard', title: 'Visa Acquisition', description: 'We facilitate with visa documentation and services' },

                                  { icon: 'Bus', title: 'Luxury Transportation', description: 'We offer luxury busses and private vehicle' },

                                  { icon: 'Building2', title: '5 Star Accommodation', description: 'Get a comfort living 5 star hotel facility' },

                                  { icon: 'BedDouble', title: 'Sofa Mattress in Mina', description: 'Premium quality sofas and mattress' },

                                  { icon: 'BookOpen', title: 'Guide & Scholar', description: '3 to 4 training sessions with renowned scholars' },

                                ]).map((svc: any, sIdx: number, allItems: any[]) => (

                                  <div key={sIdx} className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex flex-col gap-2">

                                    <div className="flex justify-between items-center">

                                      <span className="text-[10px] font-extrabold text-gray-500">CARD #{sIdx + 1}</span>

                                      <button

                                        onClick={() => {

                                          const updated = [...allItems];

                                          updated.splice(sIdx, 1);

                                          updateSectionData(sec.id, 'items', updated);

                                        }}

                                        className="border-0 bg-red-100 text-red rounded p-2 text-xs cursor-pointer hover:bg-red-200 transition-colors flex items-center gap-1 font-semibold"

                                        title="Remove card"

                                      >

                                        <Trash2 className="h-4 w-4" />

                                      </button>

                                    </div>

                                    <div className="grid grid-cols-[50px_1fr] gap-2">

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">ICON</label>

                                        <input

                                          type="text"

                                          value={svc.icon || ''}

                                          onChange={(e) => {

                                            const updated = [...allItems];

                                            updated[sIdx] = { ...updated[sIdx], icon: e.target.value };

                                            updateSectionData(sec.id, 'items', updated);

                                          }}

                                          className="w-full p-1.5 rounded-md border border-slate-300 text-sm text-center"

                                        />

                                      </div>

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">TITLE</label>

                                        <input

                                          type="text"

                                          value={svc.title || ''}

                                          onChange={(e) => {

                                            const updated = [...allItems];

                                            updated[sIdx] = { ...updated[sIdx], title: e.target.value };

                                            updateSectionData(sec.id, 'items', updated);

                                          }}

                                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"

                                        />

                                      </div>

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">DESCRIPTION</label>

                                      <input

                                        type="text"

                                        value={svc.description || ''}

                                        onChange={(e) => {

                                          const updated = [...allItems];

                                          updated[sIdx] = { ...updated[sIdx], description: e.target.value };

                                          updateSectionData(sec.id, 'items', updated);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] bg-white"

                                      />

                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}



                            {sec.type === 'Package Brochure' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <div className="flex gap-2 pb-2 border-b border-slate-200">

                                  <div>

                                    <span className="text-xs font-extrabold text-primary uppercase">

                                      📸 PACKAGE BROCHURES & FLYERS (BULK UPLOADER)

                                    </span>

                                    <p className="text-[11px] text-gray-500 mt-0.5">

                                      Upload 1 or more promotional flyers. 1 brochure will center, multiple will display in a responsive grid.

                                    </p>

                                  </div>

                                  <div className="flex items-center gap-2">

                                    <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-white hover:text-primary text-white text-xs font-bold cursor-pointer transition-colors shadow-sm">

                                      <Upload className="w-3.5 h-3.5" />

                                      <span>Bulk Upload</span>

                                      <input

                                        type="file"

                                        accept="image/*"

                                        multiple

                                        className="hidden"

                                        onChange={(e) => {

                                          const files = Array.from(e.target.files || []) as File[];

                                          if (files.length === 0) return;

                                          const currentImages = Array.isArray(sec.data?.images) ? [...sec.data.images] : [];



                                          (async () => {

                                            for (const file of files) {

                                              const url = await uploadFile(file, 'brochures');

                                              if (url) {

                                                const alt = generateAutoAltText(file, sec.data?.title || 'Package Brochure');

                                                currentImages.push({

                                                  image: url,

                                                  alt: alt,

                                                  title: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')

                                                });

                                                updateSectionData(sec.id, 'images', [...currentImages]);

                                              }

                                            }

                                          })();

                                        }}

                                      />

                                    </label>

                                    <button

                                      type="button"

                                      onClick={() => {

                                        const currentImages = Array.isArray(sec.data?.images) ? [...sec.data.images] : [];

                                        currentImages.push({ image: '', alt: 'Package Brochure', title: '' });

                                        updateSectionData(sec.id, 'images', currentImages);

                                      }}

                                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"

                                    >

                                      + Add Single

                                    </button>

                                  </div>

                                </div>



                                {/* Empty state or image grid with previews */}

                                {(!sec.data?.images || !Array.isArray(sec.data.images) || sec.data.images.length === 0) ? (

                                  <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center flex flex-col items-center justify-center bg-slate-50">

                                    <div className="w-12 h-12 rounded-full bg-emerald-100 text-primary flex items-center justify-center mb-3">

                                      <Upload className="w-6 h-6" />

                                    </div>

                                    <p className="text-sm font-bold text-slate-700 mb-1">No brochure images uploaded yet</p>

                                    <p className="text-xs text-gray-500 mb-4">Select multiple image files at once to upload them instantly</p>

                                    <label className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-white hover:text-primary text-white text-xs font-bold cursor-pointer transition-colors shadow-sm">

                                      <Upload className="w-4 h-4" />

                                      <span>Choose Brochure Files</span>

                                      <input

                                        type="file"

                                        accept="image/*"

                                        multiple

                                        className="hidden"

                                        onChange={(e) => {

                                          const files = Array.from(e.target.files || []) as File[];

                                          if (files.length === 0) return;

                                          const currentImages = Array.isArray(sec.data?.images) ? [...sec.data.images] : [];



                                          (async () => {

                                            for (const file of files) {

                                              const url = await uploadFile(file, 'brochures');

                                              if (url) {

                                                const alt = generateAutoAltText(file, sec.data?.title || 'Package Brochure');

                                                currentImages.push({

                                                  image: url,

                                                  alt: alt,

                                                  title: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')

                                                });

                                                updateSectionData(sec.id, 'images', [...currentImages]);

                                              }

                                            }

                                          })();

                                        }}

                                      />

                                    </label>

                                  </div>

                                ) : (

                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

                                    {(sec.data?.images || []).map((item: any, imgIdx: number, arr: any[]) => {

                                      const imgSrc = typeof item === 'string' ? item : item?.image || '';

                                      const imgAlt = typeof item === 'string' ? 'Package Brochure' : item?.alt || '';

                                      const imgLink = typeof item === 'string' ? '' : item?.link || item?.url || '';

                                      const isDraggingThis = draggedBrochure?.secId === sec.id && draggedBrochure?.index === imgIdx;



                                      return (

                                        <div

                                          key={imgIdx}

                                          draggable

                                          onDragStart={(e) => {

                                            e.dataTransfer.effectAllowed = 'move';

                                            e.dataTransfer.setData('text/plain', String(imgIdx));

                                            setDraggedBrochure({ secId: sec.id, index: imgIdx });

                                          }}

                                          onDragOver={(e) => {

                                            e.preventDefault();

                                            e.dataTransfer.dropEffect = 'move';

                                          }}

                                          onDrop={(e) => {

                                            e.preventDefault();

                                            if (!draggedBrochure || draggedBrochure.secId !== sec.id || draggedBrochure.index === imgIdx) return;

                                            const list = [...(sec.data?.images || [])];

                                            const [moved] = list.splice(draggedBrochure.index, 1);

                                            list.splice(imgIdx, 0, moved);

                                            updateSectionData(sec.id, 'images', list);

                                            setDraggedBrochure(null);

                                          }}

                                          onDragEnd={() => setDraggedBrochure(null)}

                                          className={`bg-slate-50 border rounded-xl p-3 flex flex-col gap-2.5 relative group shadow-sm transition-all ${isDraggingThis

                                            ? 'opacity-40 border-dashed border-primary scale-[0.98]'

                                            : 'border-slate-200 hover:shadow-md hover:border-slate-300'

                                            }`}

                                        >

                                          <div className="flex justify-between items-center gap-2">

                                            <div className="flex items-center gap-1.5 text-gray-500">

                                              <span

                                                className="cursor-grab active:cursor-grabbing p-1 -ml-1 rounded hover:bg-slate-200 text-gray-500 hover:text-slate-700 transition-colors"

                                                title="Drag to reorder flyer"

                                              >

                                                <GripVertical className="w-3.5 h-3.5" />

                                              </span>

                                              <span className="text-[10px] font-extrabold text-slate-600 uppercase tracking-wider">

                                                FLYER #{imgIdx + 1}

                                              </span>

                                            </div>



                                            <div className="flex items-center gap-1">

                                              {/* Reorder Left / Up button */}

                                              <button

                                                type="button"

                                                disabled={imgIdx === 0}

                                                onClick={() => {

                                                  if (imgIdx === 0) return;

                                                  const list = [...(sec.data?.images || [])];

                                                  const temp = list[imgIdx];

                                                  list[imgIdx] = list[imgIdx - 1];

                                                  list[imgIdx - 1] = temp;

                                                  updateSectionData(sec.id, 'images', list);

                                                }}

                                                className="border-0 bg-slate-200/80 hover:bg-slate-300 text-slate-700 rounded p-1 text-[10px] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors"

                                                title="Move flyer backward"

                                              >

                                                <ArrowLeft className="w-3 h-3" />

                                              </button>



                                              {/* Reorder Right / Down button */}

                                              <button

                                                type="button"

                                                disabled={imgIdx === arr.length - 1}

                                                onClick={() => {

                                                  if (imgIdx === arr.length - 1) return;

                                                  const list = [...(sec.data?.images || [])];

                                                  const temp = list[imgIdx];

                                                  list[imgIdx] = list[imgIdx + 1];

                                                  list[imgIdx + 1] = temp;

                                                  updateSectionData(sec.id, 'images', list);

                                                }}

                                                className="border-0 bg-slate-200/80 hover:bg-slate-300 text-slate-700 rounded p-1 text-[10px] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors"

                                                title="Move flyer forward"

                                              >

                                                <ArrowRight className="w-3 h-3" />

                                              </button>



                                              {/* Remove button */}

                                              <button

                                                type="button"

                                                onClick={() => {

                                                  const updated = [...(sec.data?.images || [])];

                                                  updated.splice(imgIdx, 1);

                                                  updateSectionData(sec.id, 'images', updated);

                                                }}

                                                className="border-0 bg-red-100 text-red rounded p-1.5 text-[11px] cursor-pointer hover:bg-red-200 transition-colors flex items-center gap-1 font-bold ml-1"

                                                title="Remove brochure"

                                              >

                                                <Trash2 className="w-3 h-3" />

                                              </button>

                                            </div>

                                          </div>



                                          {/* Image Upload Widget / Live Preview */}

                                          <ImageUploadWidget

                                            value={imgSrc}

                                            onChange={(newUrl) => {

                                              const updated = [...(sec.data?.images || [])];

                                              if (typeof updated[imgIdx] === 'string') {

                                                updated[imgIdx] = { image: newUrl, alt: imgAlt || 'Package Brochure', link: imgLink, url: imgLink };

                                              } else {

                                                updated[imgIdx] = { ...updated[imgIdx], image: newUrl };

                                              }

                                              updateSectionData(sec.id, 'images', updated);

                                            }}

                                            subfolder="brochures"

                                            hideManualUrl={false}

                                          />



                                          {/* Link URL (Optional) */}

                                          <div>

                                            <label className="block text-[9px] font-bold text-gray-500 mb-0.5 uppercase">Link URL (Optional)</label>

                                            <input

                                              type="text"

                                              value={imgLink}

                                              onChange={(e) => {

                                                const updated = [...(sec.data?.images || [])];

                                                if (typeof updated[imgIdx] === 'string') {

                                                  updated[imgIdx] = { image: imgSrc, alt: imgAlt || 'Package Brochure', link: e.target.value, url: e.target.value };

                                                } else {

                                                  updated[imgIdx] = { ...updated[imgIdx], link: e.target.value, url: e.target.value };

                                                }

                                                updateSectionData(sec.id, 'images', updated);

                                              }}

                                              placeholder="e.g. /hajj-packages or https://wa.me/..."

                                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-900 bg-white"

                                            />

                                          </div>



                                          {/* Alt Text */}

                                          <div>

                                            <label className="block text-[9px] font-bold text-gray-500 mb-0.5 uppercase">SEO Alt Text</label>

                                            <input

                                              type="text"

                                              value={imgAlt}

                                              onChange={(e) => {

                                                const updated = [...(sec.data?.images || [])];

                                                if (typeof updated[imgIdx] === 'string') {

                                                  updated[imgIdx] = { image: imgSrc, alt: e.target.value, link: imgLink, url: imgLink };

                                                } else {

                                                  updated[imgIdx] = { ...updated[imgIdx], alt: e.target.value };

                                                }

                                                updateSectionData(sec.id, 'images', updated);

                                              }}

                                              placeholder="e.g. Luxury Hajj Package Brochure"

                                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 bg-white"

                                            />

                                          </div>

                                        </div>

                                      );

                                    })}

                                  </div>

                                )}

                              </div>

                            )}



                            {sec.type === 'Gallery' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">

                                  <div>

                                    <span className="text-xs font-extrabold text-primary uppercase">GALLERY IMAGES & VIDEOS</span>

                                    <p className="text-[11px] text-gray-500 mt-0.5">Images keep their full aspect ratio and display in a responsive masonry layout. Videos appear below the images.</p>

                                  </div>

                                  <div className="flex items-center gap-2">

                                    <label className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white shadow-sm cursor-pointer">

                                      <Upload className="w-3.5 h-3.5" /> Bulk Upload Images

                                      <input

                                        type="file"

                                        accept="image/*"

                                        multiple

                                        className="hidden"

                                        onChange={(event) => {

                                          const files = Array.from(event.target.files || []) as File[];

                                          if (!files.length) return;

                                          const galleryName = (slug.replace(/^\/+|\/+$/g, '').split('/').pop() || 'main-gallery').toLowerCase().replace(/[^a-z0-9-]+/g, '-');

                                          const subfolder = `gallery/${galleryName}`;

                                          const current = Array.isArray(sec.data?.images) ? [...sec.data.images] : [];

                                          (async () => {

                                            for (const file of files) {

                                              const url = await uploadFile(file, subfolder);

                                              if (url) {

                                                current.push({ image: url, alt: generateAutoAltText(file, sec.data?.title || title || 'Gallery'), title: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ') });

                                                updateSectionData(sec.id, 'images', [...current]);

                                              }

                                            }

                                          })();

                                          event.currentTarget.value = '';

                                        }}

                                      />

                                    </label>

                                    <button

                                      type="button"

                                      onClick={() => updateSectionData(sec.id, 'images', [...(Array.isArray(sec.data?.images) ? sec.data.images : []), { image: '', alt: '', title: '' }])}

                                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"

                                    >+ Add Single</button>

                                  </div>

                                </div>



                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">

                                  {(Array.isArray(sec.data?.images) ? sec.data.images : []).map((item: any, imageIndex: number, items: any[]) => {

                                    const imageSrc = typeof item === 'string' ? item : item?.image || '';

                                    const imageAlt = typeof item === 'string' ? '' : item?.alt || '';

                                    const imageTitle = typeof item === 'string' ? '' : item?.title || '';

                                    const galleryName = (slug.replace(/^\/+|\/+$/g, '').split('/').pop() || 'main-gallery').toLowerCase().replace(/[^a-z0-9-]+/g, '-');

                                    const updateImage = (changes: Record<string, string>) => {

                                      const updated = [...items];

                                      updated[imageIndex] = { ...(typeof updated[imageIndex] === 'string' ? { image: updated[imageIndex] } : updated[imageIndex]), ...changes };

                                      updateSectionData(sec.id, 'images', updated);

                                    };

                                    return (

                                      <div key={imageIndex} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">

                                        {imageSrc ? <img src={imageSrc} alt={imageAlt || 'Gallery preview'} className="mb-2 h-32 w-full rounded object-cover" /> : <div className="mb-2 flex h-32 items-center justify-center rounded border-2 border-dashed border-slate-300 text-xs text-gray-500">No image selected</div>}

                                        <ImageUploadWidget value={imageSrc} onChange={(url) => updateImage({ image: url })} subfolder={`gallery/${galleryName}`} hideManualUrl={false} />

                                        <input value={imageTitle} onChange={(event) => updateImage({ title: event.target.value })} placeholder="Image title (optional)" className="mt-2 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900" />

                                        <input value={imageAlt} onChange={(event) => updateImage({ alt: event.target.value })} placeholder="SEO alt text" className="mt-2 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900" />

                                        <div className="mt-2 flex justify-between gap-1">

                                          <button type="button" disabled={imageIndex === 0} onClick={() => { const updated = [...items];[updated[imageIndex - 1], updated[imageIndex]] = [updated[imageIndex], updated[imageIndex - 1]]; updateSectionData(sec.id, 'images', updated); }} className="rounded bg-slate-200 px-2 py-1 text-xs disabled:opacity-40">Move left</button>

                                          <button type="button" disabled={imageIndex === items.length - 1} onClick={() => { const updated = [...items];[updated[imageIndex], updated[imageIndex + 1]] = [updated[imageIndex + 1], updated[imageIndex]]; updateSectionData(sec.id, 'images', updated); }} className="rounded bg-slate-200 px-2 py-1 text-xs disabled:opacity-40">Move right</button>

                                          <button type="button" onClick={() => updateSectionData(sec.id, 'images', items.filter((_: any, index: number) => index !== imageIndex))} title="Remove item" aria-label="Remove item" className="rounded bg-red-100 p-2 text-red-700"><Trash2 className="h-4 w-4" /></button>

                                        </div>

                                      </div>

                                    );

                                  })}

                                </div>



                                <div className="border-t border-slate-200 pt-3">

                                  <div className="mb-2 flex items-center justify-between">

                                    <span className="text-[11px] font-extrabold uppercase text-primary">Embedded Videos</span>

                                    <button type="button" onClick={() => updateSectionData(sec.id, 'videos', [...(Array.isArray(sec.data?.videos) ? sec.data.videos : []), { url: '', title: '' }])} className="rounded bg-primary px-2.5 py-1 text-[11px] font-bold text-white">+ Add Video</button>

                                  </div>

                                  {(Array.isArray(sec.data?.videos) ? sec.data.videos : []).map((video: any, videoIndex: number) => (

                                    <div key={videoIndex} className="mb-2 grid grid-cols-[1fr_1fr_auto] gap-2">

                                      <input value={typeof video === 'string' ? video : video?.url || ''} onChange={(event) => updateSectionData(sec.id, 'videos', (Array.isArray(sec.data?.videos) ? sec.data.videos : []).map((entry: any, index: number) => index === videoIndex ? { ...(typeof entry === 'string' ? {} : entry), url: event.target.value } : entry))} placeholder="YouTube, Vimeo, TikTok, or embed URL" className="rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900" />

                                      <input value={typeof video === 'string' ? '' : video?.title || ''} onChange={(event) => updateSectionData(sec.id, 'videos', (Array.isArray(sec.data?.videos) ? sec.data.videos : []).map((entry: any, index: number) => index === videoIndex ? { ...(typeof entry === 'string' ? { url: entry } : entry), title: event.target.value } : entry))} placeholder="Video title (optional)" className="rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900" />

                                      <button type="button" onClick={() => updateSectionData(sec.id, 'videos', (Array.isArray(sec.data?.videos) ? sec.data.videos : []).filter((_: any, index: number) => index !== videoIndex))} title="Remove item" aria-label="Remove item" className="rounded bg-red-100 p-2 text-red-700"><Trash2 className="h-4 w-4" /></button>

                                    </div>

                                  ))}

                                </div>

                              </div>

                            )}



                            {sec.type === 'FAQ' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <div className="flex items-center justify-between border-b border-slate-200 pb-2">

                                  <span className="text-[11px] font-extrabold uppercase text-primary">FAQ ACCORDION ITEMS</span>



                                </div>

                                {(Array.isArray(sec.data?.items) ? sec.data.items : []).map((item: any, itemIndex: number) => (

                                  <div key={itemIndex} className="rounded-lg border border-slate-200 bg-slate-50 p-3">

                                    <div className="mb-2 flex items-center justify-between gap-2">

                                      <span className="text-[10px] font-bold uppercase text-gray-500">Question {itemIndex + 1}</span>

                                      <button

                                        type="button"

                                        onClick={() => updateSectionData(sec.id, 'items', (sec.data?.items || []).filter((_: any, index: number) => index !== itemIndex))}

                                        className="text-[10px] font-bold text-red"

                                      >

                                        <Trash2 className="w-3.5 h-3.5" />

                                      </button>

                                    </div>

                                    <input

                                      type="text"

                                      value={item.question || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'items', (sec.data?.items || []).map((faq: any, index: number) => index === itemIndex ? { ...faq, question: e.target.value } : faq))}

                                      placeholder="Question"

                                      className="mb-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"

                                    />

                                    <textarea

                                      rows={5}

                                      value={item.answer || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'items', (sec.data?.items || []).map((faq: any, index: number) => index === itemIndex ? { ...faq, answer: e.target.value } : faq))}

                                      placeholder="Answer"

                                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"

                                    />

                                  </div>

                                ))}

                                <div className="flex justify-end pt-1">
                                  <button
                                    type="button"
                                    onClick={() => updateSectionData(sec.id, 'items', [...(Array.isArray(sec.data?.items) ? sec.data.items : []), { question: 'New frequently asked question', answer: 'Add the answer for this question.' }])}
                                    className="rounded-md bg-primary px-3 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:opacity-90"
                                  >
                                    + Add Question
                                  </button>
                                </div>

                              </div>

                            )}



                            {sec.type === 'Pilgrimage Offers & Quick Links' && (
                              <div className="mt-1 space-y-5 rounded-xl border border-slate-200 bg-white p-4">
                                <div>
                                  <h4 className="m-0 text-sm font-extrabold text-primary">Pilgrimage Offers & Quick Links</h4>
                                  <p className="mb-0 mt-1 text-xs text-gray-500">Reusable section with a white background. Set its position by adding/moving it on a page. Each card has an independent link. Empty URLs stay inactive until you enter a destination.</p>
                                </div>

                                <div className="grid gap-3 md:grid-cols-2">
                                  {([['eyebrow', 'Eyebrow label'], ['title', 'Main heading']] as const).map(([field, label]) => (
                                    <label key={field} className="block text-xs font-semibold text-slate-700">
                                      {label}
                                      <input type="text" value={sec.data?.[field] ?? PILGRIMAGE_OFFERS_DEFAULTS[field]}
                                        onChange={(e) => updateSectionData(sec.id, field, e.target.value)}
                                        placeholder={PILGRIMAGE_OFFERS_DEFAULTS[field]}
                                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                    </label>
                                  ))}
                                </div>
                                <p className="m-0 text-[11px] text-slate-500">Main heading uses <code>font-serif text-primary text-[clamp(1.5rem,2.2vw,2.25rem)] leading-[0.98] !justify-center</code>.</p>

                                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                                  <h5 className="m-0 text-xs font-extrabold text-primary">LEFT: WHAT WE OFFER</h5>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Card heading
                                    <input value={sec.data?.leftTitle ?? PILGRIMAGE_OFFERS_DEFAULTS.leftTitle}
                                      onChange={(e) => updateSectionData(sec.id, 'leftTitle', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                  </label>
                                  <div className="grid gap-3 md:grid-cols-2">
                                    <div>
                                      <p className="mb-1 text-xs font-semibold text-slate-700">Image (optional override)</p>
                                      <ImageUploadWidget value={sec.data?.offerImage || ''}
                                        onChange={(url) => updateSectionData(sec.id, 'offerImage', url)} subfolder="sections" />
                                      <p className="m-0 mt-1 text-[11px] text-slate-500">Uses the reference collage by default. Upload an image to replace it.</p>
                                    </div>
                                    <label className="block text-xs font-semibold text-slate-700">
                                      Image alt text
                                      <input value={sec.data?.offerImageAlt ?? PILGRIMAGE_OFFERS_DEFAULTS.offerImageAlt}
                                        onChange={(e) => updateSectionData(sec.id, 'offerImageAlt', e.target.value)}
                                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                    </label>
                                  </div>
                                  {([['leftParagraph1', 'First paragraph'], ['leftParagraph2', 'Second paragraph']] as const).map(([field, label]) => (
                                    <label key={field} className="block text-xs font-semibold text-slate-700">
                                      {label}
                                      <textarea rows={3} value={sec.data?.[field] ?? PILGRIMAGE_OFFERS_DEFAULTS[field]}
                                        onChange={(e) => updateSectionData(sec.id, field, e.target.value)}
                                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                    </label>
                                  ))}
                                  <div>
                                    <p className="mb-2 text-xs font-bold text-slate-700">Four benefit labels</p>
                                    <div className="grid gap-2 md:grid-cols-2">
                                      {PILGRIMAGE_OFFERS_DEFAULTS.features.map((fallback, i) => (
                                        <label className="block text-xs font-semibold text-slate-700" key={i}>
                                          Benefit {i + 1}
                                          <input type="text" value={sec.data?.features?.[i] ?? fallback}
                                            onChange={(e) => {
                                              const next = [...(Array.isArray(sec.data?.features) ? sec.data.features : PILGRIMAGE_OFFERS_DEFAULTS.features)];
                                              next[i] = e.target.value;
                                              updateSectionData(sec.id, 'features', next);
                                            }}
                                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                        </label>
                                      ))}
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                                  <h5 className="m-0 text-xs font-extrabold text-primary">RIGHT: 5 STAR & AFFORDABLE PACKAGES</h5>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Card heading
                                    <input value={sec.data?.rightTitle ?? PILGRIMAGE_OFFERS_DEFAULTS.rightTitle}
                                      onChange={(e) => updateSectionData(sec.id, 'rightTitle', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                  </label>
                                  {([['rightParagraph1', 'First paragraph'], ['rightParagraph2', 'Second paragraph']] as const).map(([field, label]) => (
                                    <label key={field} className="block text-xs font-semibold text-slate-700">
                                      {label}
                                      <textarea rows={field === 'rightParagraph1' ? 5 : 2}
                                        value={sec.data?.[field] ?? PILGRIMAGE_OFFERS_DEFAULTS[field]}
                                        onChange={(e) => updateSectionData(sec.id, field, e.target.value)}
                                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                    </label>
                                  ))}
                                </div>

                                <div className="space-y-3">
                                  <h5 className="m-0 text-xs font-extrabold text-primary">CARD LINKS &amp; DESTINATIONS</h5>
                                  <p className="m-0 text-[11px] text-slate-500">Enter a relative slug, such as <code>/hajj-packages</code>, or a full HTTPS URL. Each card becomes clickable when its URL is set.</p>
                                  {(['makkah', 'madinah', 'insurance', 'hajj'] as const).map((name) => {
                                    const titleKey = `${name}Title` as const;
                                    const descriptionKey = `${name}Description` as const;
                                    const actionKey = `${name}Action` as const;
                                    const urlKey = `${name}Url` as const;
                                    return (
                                      <div key={name} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                                        <h6 className="m-0 text-xs font-extrabold capitalize text-primary">{name === 'hajj' ? 'Hajj Packages 2027 (large red button)' : name === 'makkah' ? 'Live Makkah' : name === 'madinah' ? 'Live Madinah' : 'Travel Insurance'}</h6>
                                        <div className="grid gap-3 md:grid-cols-2">
                                          <label className="block text-xs font-semibold text-slate-700">
                                            Card title
                                            <input value={sec.data?.[titleKey] ?? PILGRIMAGE_OFFERS_DEFAULTS[titleKey]}
                                              onChange={(e) => updateSectionData(sec.id, titleKey, e.target.value)}
                                              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                          </label>
                                          <label className="block text-xs font-semibold text-slate-700">
                                            Description
                                            <input value={sec.data?.[descriptionKey] ?? PILGRIMAGE_OFFERS_DEFAULTS[descriptionKey]}
                                              onChange={(e) => updateSectionData(sec.id, descriptionKey, e.target.value)}
                                              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                          </label>
                                          {name !== 'hajj' && (
                                            <label className="block text-xs font-semibold text-slate-700">
                                              Call-to-action label
                                              <input value={sec.data?.[actionKey] ?? (name === 'makkah' ? PILGRIMAGE_OFFERS_DEFAULTS.makkahAction : name === 'madinah' ? PILGRIMAGE_OFFERS_DEFAULTS.madinahAction : PILGRIMAGE_OFFERS_DEFAULTS.insuranceAction)}
                                                onChange={(e) => updateSectionData(sec.id, actionKey, e.target.value)}
                                                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                            </label>
                                          )}
                                          <label className="block text-xs font-semibold text-slate-700">
                                            Destination slug / URL
                                            <input type="text" value={sec.data?.[urlKey] || ''}
                                              onChange={(e) => updateSectionData(sec.id, urlKey, e.target.value)}
                                              placeholder={name === 'hajj' ? '/hajj-packages' : '/your-page-slug'}
                                              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                          </label>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}


                            {sec.type === 'Elegant Text Content' && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 mt-1">
                                <div>
                                  <h4 className="text-sm font-extrabold text-primary m-0">Elegant Text Content</h4>
                                  <p className="text-xs text-gray-500 mt-1 mb-0">Text stays on the left, with the image on the right. On mobile, the image appears beneath the text.</p>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional small label
                                    <input type="text" maxLength={100} value={sec.data?.eyebrow || ''}
                                      onChange={e => updateSectionData(sec.id, 'eyebrow', e.target.value)}
                                      placeholder="e.g. OUR PACKAGES"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional section heading
                                    <input type="text" maxLength={170} value={sec.data?.title || ''}
                                      onChange={e => updateSectionData(sec.id, 'title', e.target.value)}
                                      placeholder="Leave empty to use headings in your content"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                </div>

                                {/* Section Image Block */}
                                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                                  <div className="flex items-center justify-between">
                                    <div>
                                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                        <ImageIcon className="w-3.5 h-3.5 text-primary" /> Section Featured Image (Optional)
                                      </span>
                                      <p className="text-[11px] text-gray-500 m-0">Displays to the right of the text, with no card or overlay.</p>
                                    </div>
                                    {sec.data?.image && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          updateSectionData(sec.id, 'image', '');
                                          updateSectionData(sec.id, 'imageAlt', '');
                                        }}
                                        className="text-xs text-red hover:underline font-medium"
                                      >
                                        Remove Image
                                      </button>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                                    <div>
                                      <ImageUploadWidget
                                        value={sec.data?.image || ''}
                                        onChange={url => updateSectionData(sec.id, 'image', url)}
                                        subfolder="sections"
                                      />
                                    </div>
                                    <div className="space-y-2">
                                      <label className="block text-xs font-semibold text-slate-700">
                                        Image Alt Text (SEO)
                                        <input
                                          type="text"
                                          value={sec.data?.imageAlt || ''}
                                          onChange={e => updateSectionData(sec.id, 'imageAlt', e.target.value)}
                                          placeholder="e.g. Nusuk Platform Hajj Services"
                                          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                                        />
                                      </label>
                                    </div>
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional button text
                                    <input type="text" maxLength={90} value={sec.data?.buttonText || ''}
                                      onChange={e => updateSectionData(sec.id, 'buttonText', e.target.value)}
                                      placeholder="e.g. Learn More"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional button URL
                                    <input type="text" value={sec.data?.buttonUrl || ''}
                                      onChange={e => updateSectionData(sec.id, 'buttonUrl', e.target.value)}
                                      placeholder="e.g. /contact"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                </div>
                                <label className="block text-xs font-semibold text-slate-700">Section text (Tiptap editor)</label>
                                <TiptapEditor
                                  value={sec.data?.content || ''}
                                  onChange={html => updateSectionData(sec.id, 'content', html)}
                                  minHeight="220px"
                                />
                                <p className="text-xs text-gray-500 m-0">Use Heading 2 and Heading 3 for titles inside the text. The styling is automatic. Existing Rich Text sections are unchanged.</p>
                              </div>
                            )}

                            {sec.type === 'Elegant Video Section' && (
                              <div className="mt-1 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                                <div>
                                  <h4 className="m-0 text-sm font-extrabold text-primary">Elegant Video Section</h4>
                                  <p className="mb-0 mt-1 text-xs text-gray-500">Editorial text stays on the left, with a portrait video on the right. On mobile, the video appears beneath the text.</p>
                                </div>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional small label
                                    <input type="text" maxLength={100} value={sec.data?.eyebrow || ''}
                                      onChange={e => updateSectionData(sec.id, 'eyebrow', e.target.value)}
                                      placeholder="e.g. A MESSAGE FROM OUR TEAM"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Heading
                                    <input type="text" maxLength={170} value={sec.data?.title || ''}
                                      onChange={e => updateSectionData(sec.id, 'title', e.target.value)}
                                      placeholder="Main heading"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Heading highlight
                                    <input type="text" maxLength={100} value={sec.data?.highlight || ''}
                                      onChange={e => updateSectionData(sec.id, 'highlight', e.target.value)}
                                      placeholder="Optional colored words"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Attribution / author
                                    <input type="text" maxLength={120} value={sec.data?.author || ''}
                                      onChange={e => updateSectionData(sec.id, 'author', e.target.value)}
                                      placeholder="Optional name or team"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                </div>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    First paragraph
                                    <textarea rows={5} maxLength={2500} value={sec.data?.paragraphOne || ''}
                                      onChange={e => updateSectionData(sec.id, 'paragraphOne', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Second paragraph
                                    <textarea rows={5} maxLength={2500} value={sec.data?.paragraphTwo || ''}
                                      onChange={e => updateSectionData(sec.id, 'paragraphTwo', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                </div>
                                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                                  <span className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                                    Video source (optional)
                                  </span>
                                  <label className="mb-3 block text-xs font-semibold text-slate-700">
                                    YouTube URL
                                    <input
                                      type="text"
                                      value={sec.data?.youtubeUrl || ''}
                                      onChange={e => {
                                        updateSectionData(sec.id, 'youtubeUrl', e.target.value);
                                        if (e.target.value.trim()) updateSectionData(sec.id, 'videoUrl', '');
                                      }}
                                      placeholder="https://www.youtube.com/watch?v=..."
                                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                                    />
                                  </label>
                                  {sec.data?.youtubeUrl && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const ytId = getYouTubeVideoId(String(sec.data?.youtubeUrl || ''));
                                        if (ytId) updateSectionData(sec.id, 'videoPoster', `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
                                      }}
                                      disabled={!getYouTubeVideoId(String(sec.data?.youtubeUrl || ''))}
                                      className="mb-3 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      Use YouTube Thumbnail
                                    </button>
                                  )}
                                  <span className="mb-2 block text-xs font-semibold text-slate-700">Or select MP4 from Media Library</span>
                                  <VideoUploadWidget
                                    value={sec.data?.videoUrl || ''}
                                    onChange={url => {
                                      updateSectionData(sec.id, 'videoUrl', url);
                                      if (url.trim()) updateSectionData(sec.id, 'youtubeUrl', '');
                                    }}
                                  />
                                </div>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                  <div>
                                    <label className="mb-1 block text-xs font-semibold text-slate-700">Video poster (optional)</label>
                                    <ImageUploadWidget
                                      value={sec.data?.videoPoster || ''}
                                      onChange={url => updateSectionData(sec.id, 'videoPoster', url)}
                                      subfolder="sections"
                                      compact
                                    />
                                  </div>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Video fit
                                    <select value={sec.data?.videoFit || 'cover'} onChange={e => updateSectionData(sec.id, 'videoFit', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                                      <option value="cover">Cover</option>
                                      <option value="contain">Contain</option>
                                      <option value="fill">Fill</option>
                                    </select>
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Video position
                                    <select value={sec.data?.videoPosition || 'center'} onChange={e => updateSectionData(sec.id, 'videoPosition', e.target.value)}
                                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                                      <option value="center">Center</option>
                                      <option value="top">Top</option>
                                      <option value="bottom">Bottom</option>
                                      <option value="left">Left</option>
                                      <option value="right">Right</option>
                                      <option value="center top">Center top</option>
                                      <option value="center bottom">Center bottom</option>
                                    </select>
                                  </label>
                                </div>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional button text
                                    <input type="text" maxLength={90} value={sec.data?.buttonText || ''}
                                      onChange={e => updateSectionData(sec.id, 'buttonText', e.target.value)}
                                      placeholder="e.g. Learn More"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Optional button URL
                                    <input type="text" value={sec.data?.buttonUrl || ''}
                                      onChange={e => updateSectionData(sec.id, 'buttonUrl', e.target.value)}
                                      placeholder="e.g. /contact"
                                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                  </label>
                                </div>
                                <label className="block text-xs font-semibold text-slate-700">Additional rich text content (optional)</label>
                                <TiptapEditor
                                  value={sec.data?.content || ''}
                                  onChange={html => updateSectionData(sec.id, 'content', html)}
                                  minHeight="220px"
                                />
                                <p className="m-0 text-xs text-gray-500">Use this for any extra formatted copy below the two paragraphs.</p>
                              </div>
                            )}


                            {(sec.type === 'Text Block (Rich Text)' || sec.type === 'Packages Content (Rich Text)') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <span className="text-[11px] font-extrabold text-primary uppercase">

                                  📝 Rich Text Content Editor

                                </span>

                                <TiptapEditor

                                  value={sec.data?.content || ''}

                                  onChange={(html) => updateSectionData(sec.id, 'content', html)}

                                  minHeight="200px"

                                />

                                <p className="text-[10px] text-gray-500 m-0">

                                  Content is saved as HTML and rendered on the frontend with your site&apos;s prose styles.

                                </p>

                              </div>

                            )}

                            {sec.type === 'HTML Widget' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 mt-1">

                                <div className="flex flex-wrap items-center justify-between gap-2">

                                  <span className="text-[11px] font-extrabold text-primary uppercase tracking-wider">

                                    &lt;/&gt; Custom HTML Widget

                                  </span>

                                  <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">

                                    Rendered as HTML on frontend (tags hidden)

                                  </span>

                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                                      Admin Label (Optional)

                                    </label>

                                    <input

                                      type="text"

                                      value={sec.data?.label || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'label', e.target.value)}

                                      placeholder="e.g. Trustpilot Embed"

                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                                      Container Width

                                    </label>

                                    <select

                                      value={sec.data?.container || 'contained'}

                                      onChange={(e) => updateSectionData(sec.id, 'container', e.target.value)}

                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"

                                    >

                                      <option value="contained">Contained (Max Width)</option>

                                      <option value="full">Full Width (100%)</option>

                                    </select>

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                                      Vertical Spacing

                                    </label>

                                    <select

                                      value={sec.data?.paddingY || 'none'}

                                      onChange={(e) => updateSectionData(sec.id, 'paddingY', e.target.value)}

                                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-primary"

                                    >

                                      <option value="none">None</option>

                                      <option value="sm">Small</option>

                                      <option value="md">Medium</option>

                                      <option value="lg">Large</option>

                                    </select>

                                  </div>

                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                                      BG Main (Outer Section)

                                    </label>

                                    <div className="flex items-center gap-2">

                                      <input

                                        type="color"

                                        value={/^#[0-9a-fA-F]{6}$/.test(sec.data?.bgMain || '') ? (sec.data?.bgMain ?? '#ffffff') : '#ffffff'}

                                        onChange={(e) => updateSectionData(sec.id, 'bgMain', e.target.value)}

                                        className="w-10 h-9 rounded-lg border border-slate-200 bg-white cursor-pointer p-0.5 shrink-0"

                                        aria-label="BG Main color picker"

                                      />

                                      <input

                                        type="text"

                                        value={sec.data?.bgMain ?? '#ffffff'}

                                        onChange={(e) => updateSectionData(sec.id, 'bgMain', e.target.value)}

                                        placeholder="#ffffff"

                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"

                                      />

                                    </div>

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                                      BG Inside (Center Content)

                                    </label>

                                    <div className="flex items-center gap-2">

                                      <input

                                        type="color"

                                        value={/^#[0-9a-fA-F]{6}$/.test(sec.data?.bgInside || '') ? (sec.data?.bgInside ?? '#ffffff') : '#ffffff'}

                                        onChange={(e) => updateSectionData(sec.id, 'bgInside', e.target.value)}

                                        className="w-10 h-9 rounded-lg border border-slate-200 bg-white cursor-pointer p-0.5 shrink-0"

                                        aria-label="BG Inside color picker"

                                      />

                                      <input

                                        type="text"

                                        value={sec.data?.bgInside ?? '#ffffff'}

                                        onChange={(e) => updateSectionData(sec.id, 'bgInside', e.target.value)}

                                        placeholder="#ffffff"

                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 outline-none focus:border-primary"

                                      />

                                    </div>

                                  </div>

                                </div>

                                <div>

                                  <label className="block text-[10px] font-extrabold text-gray-500 uppercase tracking-wider mb-1">

                                    HTML Code

                                  </label>

                                  <textarea

                                    value={sec.data?.html || ''}

                                    onChange={(e) => updateSectionData(sec.id, 'html', e.target.value)}

                                    rows={10}

                                    spellCheck={false}

                                    placeholder={'<div class="my-widget">\n  <!-- Paste HTML, CSS, iframe, or script embed here -->\n</div>'}

                                    style={{ color: '#ffffff', caretColor: '#ffffff' }}

                                    className="w-full p-3 rounded-xl border border-slate-300 bg-slate-950 text-white placeholder:text-slate-400 font-mono text-xs leading-relaxed outline-none focus:border-primary resize-y"

                                  />

                                </div>

                                <p className="text-[10px] text-gray-500 m-0">

                                  Enter pure HTML, &lt;style&gt;, &lt;iframe&gt;, or &lt;script&gt; code — just like the WordPress Custom HTML widget. Only the rendered output appears on the live page; raw HTML tags are never shown to visitors.

                                </p>

                              </div>

                            )}



                            {sec.type === 'PDF Embed Preview' && (
                              <PdfEmbedEditorFields
                                data={sec.data || {}}
                                onChange={(field, value) => updateSectionData(sec.id, field, value)}
                              />
                            )}

                            {(sec.type === 'Accreditations Bar' || sec.type === 'Badges Cards') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    🛡️ Accreditations & Badges Cards (Lucide / FontAwesome / SVG)

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentBadges = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [

                                        { title: 'ATOL PROTECTED', icon: 'fa-solid fa-shield-halved', iconType: 'fontawesome' },

                                        { title: 'SAUDI MINISTRY APPROVED', icon: 'fa-solid fa-mosque', iconType: 'fontawesome' },

                                        { title: 'IATA ACCREDITED', icon: 'fa-solid fa-plane-departure', iconType: 'fontawesome' },

                                        { title: 'ABTA BONDED', icon: 'fa-solid fa-stamp', iconType: 'fontawesome' }

                                      ])];

                                      currentBadges.push({ title: 'NEW ACCREDITATION BADGE', icon: 'fa-solid fa-certificate', iconType: 'fontawesome' });

                                      updateSectionData(sec.id, 'items', currentBadges);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Badge Card

                                  </button>

                                </div>

                                {((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                  { title: 'ATOL PROTECTED', icon: 'fa-solid fa-shield-halved', iconType: 'fontawesome' },

                                  { title: 'SAUDI MINISTRY APPROVED', icon: 'fa-solid fa-primary fa-mosque', iconType: 'fontawesome' },

                                  { title: 'IATA ACCREDITED', icon: 'fa-solid fa-plane-departure', iconType: 'fontawesome' },

                                  { title: 'ABTA BONDED', icon: 'fa-solid fa-stamp', iconType: 'fontawesome' }

                                ]).map((badge: any, bIdx: number, allBadges: any[]) => (

                                  <div key={bIdx} className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 grid grid-cols-[1.5fr_1.5fr_1fr_auto] gap-2 items-center">

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">TITLE / BADGE</label>

                                      <input

                                        type="text"

                                        value={badge.title || ''}

                                        onChange={(e) => {

                                          const currentBadges = [...allBadges];

                                          currentBadges[bIdx] = { ...currentBadges[bIdx], title: e.target.value };

                                          updateSectionData(sec.id, 'items', currentBadges);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-bold text-slate-900"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">ICON CLASS / NAME</label>

                                      <input

                                        type="text"

                                        value={badge.icon || ''}

                                        placeholder="fa-solid fa-shield / shield"

                                        onChange={(e) => {

                                          const currentBadges = [...allBadges];

                                          currentBadges[bIdx] = { ...currentBadges[bIdx], icon: e.target.value };

                                          updateSectionData(sec.id, 'items', currentBadges);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] text-slate-900"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">ENGINE</label>

                                      <select

                                        value={badge.iconType || 'fontawesome'}

                                        onChange={(e) => {

                                          const currentBadges = [...allBadges];

                                          currentBadges[bIdx] = { ...currentBadges[bIdx], iconType: e.target.value };

                                          updateSectionData(sec.id, 'items', currentBadges);

                                        }}

                                        className="w-full p-1.5 rounded-md border border-slate-300 text-[11px] text-slate-900"

                                      >

                                        <option value="fontawesome">FontAwesome</option>

                                        <option value="lucide">Lucide Icon</option>

                                        <option value="emoji">Emoji</option>

                                      </select>

                                    </div>

                                    <div className="pt-3.5">

                                      <button

                                        onClick={() => {

                                          const currentBadges = [...allBadges];

                                          currentBadges.splice(bIdx, 1);

                                          updateSectionData(sec.id, 'items', currentBadges);

                                        }}

                                        className="border-0 bg-red-100 text-red rounded-md p-1.5 cursor-pointer hover:bg-red-200 transition-colors flex items-center justify-center"

                                        title="Remove badge"

                                      >

                                        <Trash2 className="w-3.5 h-3.5" />

                                      </button>

                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}



                            {(sec.type === 'Visa Solutions' || sec.type === 'Visa Cards') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    🇸🇦 Visa Solutions Cards Manager (7 Visa Types)

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentVisas = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [

                                        { title: "Tourist Visa", description: "Only passport required. Explore the beauty and culture of Saudi Arabia effortlessly.", image: "/img/saudi-visa-1.webp" },

                                        { title: "Umrah Visa", description: "Requires passport and PR Card or other proof of residence.", image: "/img/saudi-visa-2.webp" },

                                        { title: "Family Visit Visa", description: "Complete list of requirements sent via email.", image: "/img/saudi-visa-3.jpg" }

                                      ])];

                                      currentVisas.push({ title: "New Visa Category", description: "Visa category description...", image: "/img/saudi-visa-1.webp" });

                                      updateSectionData(sec.id, 'items', currentVisas);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Visa Card

                                  </button>

                                </div>

                                {((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                  { title: "Tourist Visa", description: "Only passport required. Explore the beauty and culture of Saudi Arabia effortlessly.", image: "/img/saudi-visa-1.webp" },

                                  { title: "Umrah Visa", description: "Requires passport and PR Card or other proof of residence. Start your spiritual journey with official Umrah visa services.", image: "/img/saudi-visa-2.webp" },

                                  { title: "Family Visit Visa", description: "Complete list of requirements sent via email. Reunite with your loved ones quickly and securely.", image: "/img/saudi-visa-3.jpg" },

                                  { title: "Resident Iqama Visa", description: "Get all the requirements sent to your inbox. Simplify your residency process with expert guidance.", image: "/img/saudi-visa-4.webp" },

                                  { title: "Business Visit Visa", description: "We'll email the full details you need. Expand your business horizons with an authorized visa service.", image: "/img/saudi-visa-5.webp" },

                                  { title: "Work Visa", description: "Contact us for detailed requirements via email. Begin your career in Saudi Arabia with professional assistance.", image: "/img/saudi-visa-6.jpg" },

                                  { title: "Personal Visit Visa", description: "Get in touch with us today to get the detailed requirements and fast-track your Saudi personal visit visa.", image: "/img/riyadh.jpg" }

                                ]).map((vCard: any, vIdx: number, allVisas: any[]) => (

                                  <div key={vIdx} className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 flex flex-col gap-2">

                                    <div className="flex justify-between items-center">

                                      <span className="text-[10px] font-extrabold text-gray-500">VISA CARD #{vIdx + 1}</span>

                                      <button

                                        onClick={() => {

                                          const currentVisas = [...allVisas];

                                          currentVisas.splice(vIdx, 1);

                                          updateSectionData(sec.id, 'items', currentVisas);

                                        }}

                                        className="border-0 bg-red-100 text-red rounded p-2 text-xs cursor-pointer hover:bg-red-200 transition-colors flex items-center gap-1 font-semibold"

                                        title="Remove Card"

                                      >

                                        <Trash2 className="w-3 h-3" /> Card

                                      </button>

                                    </div>

                                    <div className="grid grid-cols-[1fr_2fr] gap-2">

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">VISA TITLE</label>

                                        <input

                                          type="text"

                                          value={vCard.title || ''}

                                          onChange={(e) => {

                                            const currentVisas = [...allVisas];

                                            currentVisas[vIdx] = { ...currentVisas[vIdx], title: e.target.value };

                                            updateSectionData(sec.id, 'items', currentVisas);

                                          }}

                                          className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-bold"

                                        />

                                      </div>

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">IMAGE URL</label>

                                        <ImageUploadWidget

                                          value={vCard.image || ''}

                                          onChange={(url) => {

                                            const currentVisas = [...allVisas];

                                            currentVisas[vIdx] = { ...currentVisas[vIdx], image: url };

                                            updateSectionData(sec.id, 'items', currentVisas);

                                          }}

                                          subfolder="umrah"

                                          compact={true}

                                        />

                                      </div>

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">DESCRIPTION</label>

                                      <textarea

                                        rows={2}

                                        value={vCard.description || ''}

                                        onChange={(e) => {

                                          const currentVisas = [...allVisas];

                                          currentVisas[vIdx] = { ...currentVisas[vIdx], description: e.target.value };

                                          updateSectionData(sec.id, 'items', currentVisas);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-sans"

                                      />

                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}



                            {(sec.type === 'Umrah Visa Application' || sec.type === 'Umrah Visa Requirements' || sec.type === 'Umrah Visa Order Form') && (
                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">
                                <span className="text-[11px] font-extrabold text-primary uppercase">{sec.type === 'Umrah Visa Order Form' ? 'Umrah Visa Order Form' : 'Umrah Visa Requirements & Order Form'}</span>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  {[
                                    ['title', 'REQUIREMENTS TITLE', 'Requirements for Umrah Visa Application'],
                                    ['subtitle', 'REQUIREMENTS SUBTITLE', 'Please make sure you have the following documents and information ready:'],
                                    ['formTitle', 'FORM TITLE', 'Umrah Visa Order Form'],
                                    ['formDescription', 'FORM DESCRIPTION', 'Please fill in your information to order your Umrah Visa'],
                                    ['formKey', 'FORM CONFIGURATION KEY', 'umrahVisaOrder'],
                                    ['submitLabel', 'SUBMIT BUTTON LABEL', 'Request Umrah Visa'],
                                    ['notesTitle', 'NOTES TITLE', 'Important Notes'],
                                    ['redNoticeTitle', 'RED NOTICE TITLE', "Receive Umrah Visa Same Day within 24 hour's."],
                                    ['redNoticeText', 'RED NOTICE TEXT', 'Fast and hassle-free processing with expert support.'],
                                    ['greenNoticeTitle', 'GREEN NOTICE TITLE', 'WhatsApp us for Umrah Visa Price'],
                                    ['greenNoticeText', 'GREEN NOTICE TEXT', 'Get the latest price and guidance on your application.'],
                                    ['helpTitle', 'HELP TITLE', 'Need Help?'],
                                    ['helpText', 'HELP TEXT', 'Our team is available to assist you with your Umrah visa application.'],
                                    ['helpLink', 'WHATSAPP HELP LINK', 'https://wa.me/447957197390'],
                                  ].map(([field, label, placeholder]) => (
                                    <label key={field} className="block text-[9px] font-bold text-gray-500">
                                      {label}
                                      <input
                                        type="text"
                                        value={sec.data?.[field] || ''}
                                        placeholder={placeholder}
                                        onChange={(e) => updateSectionData(sec.id, field, e.target.value)}
                                        className="mt-0.5 w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-normal"
                                      />
                                    </label>
                                  ))}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  {(sec.data?.formFields || DEFAULT_UMRAH_VISA_FORM_FIELDS).map((field: any, fieldIndex: number) => (
                                    <div key={field.id || fieldIndex} className="rounded-lg border border-slate-200 p-2">
                                      <div className="text-[9px] font-extrabold text-gray-500 uppercase mb-1">FORM FIELD {fieldIndex + 1}</div>
                                      <div className="grid grid-cols-2 gap-2">
                                        <input type="text" value={field.label || ''} placeholder="Label" onChange={(e) => { const fields = [...(sec.data?.formFields || DEFAULT_UMRAH_VISA_FORM_FIELDS)]; fields[fieldIndex] = { ...(fields[fieldIndex] || field), label: e.target.value }; updateSectionData(sec.id, 'formFields', fields); }} className="w-full px-2 py-1.5 rounded-md border border-slate-300 text-[11px]" />
                                        <input type="text" value={field.placeholder || ''} placeholder="Placeholder" onChange={(e) => { const fields = [...(sec.data?.formFields || DEFAULT_UMRAH_VISA_FORM_FIELDS)]; fields[fieldIndex] = { ...(fields[fieldIndex] || field), placeholder: e.target.value }; updateSectionData(sec.id, 'formFields', fields); }} className="w-full px-2 py-1.5 rounded-md border border-slate-300 text-[11px]" />
                                      </div>
                                      <div className="flex items-center gap-3 mt-2">
                                        <select value={field.type || 'text'} onChange={(e) => { const fields = [...(sec.data?.formFields || DEFAULT_UMRAH_VISA_FORM_FIELDS)]; fields[fieldIndex] = { ...(fields[fieldIndex] || field), type: e.target.value }; updateSectionData(sec.id, 'formFields', fields); }} className="px-2 py-1 rounded-md border border-slate-300 text-[10px]"><option value="text">Text</option><option value="email">Email</option><option value="tel">Mobile</option><option value="number">Number</option><option value="date">Date</option></select>
                                        <label className="text-[10px] text-slate-600"><input type="checkbox" checked={field.required !== false} onChange={(e) => { const fields = [...(sec.data?.formFields || DEFAULT_UMRAH_VISA_FORM_FIELDS)]; fields[fieldIndex] = { ...(fields[fieldIndex] || field), required: e.target.checked }; updateSectionData(sec.id, 'formFields', fields); }} className="mr-1" />Required</label>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                                <div className="border-t border-slate-100 pt-3">
                                  <div className="flex items-center justify-between mb-2">
                                    <div>
                                      <div className="text-[9px] font-extrabold text-gray-500 uppercase">REQUIREMENTS ITEMS</div>
                                      <div className="text-[10px] text-gray-500">Search and select an icon, then edit the title and description.</div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => updateSectionData(sec.id, 'requirements', [...(sec.data?.requirements || DEFAULT_UMRAH_VISA_REQUIREMENTS), { icon: 'Info', title: 'New requirement', description: 'Add requirement details.' }])}
                                      className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[10px] font-bold text-white"
                                    >
                                      <Plus className="h-3 w-3" /> Add item
                                    </button>
                                  </div>
                                  <div className="space-y-2">
                                    {(sec.data?.requirements || DEFAULT_UMRAH_VISA_REQUIREMENTS).map((item: any, itemIndex: number) => {
                                      const iconListId = `umrah-visa-icons-${sec.id}-${itemIndex}`;
                                      return (
                                        <div key={itemIndex} className="grid grid-cols-1 md:grid-cols-[190px_1fr_1fr_28px] gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2">
                                          <div>
                                            <label className="block text-[9px] font-bold text-gray-500">ICON SEARCH</label>
                                            <input list={iconListId} value={item.icon || 'Info'} onChange={(e) => { const items = [...(sec.data?.requirements || DEFAULT_UMRAH_VISA_REQUIREMENTS)]; items[itemIndex] = { ...(items[itemIndex] || item), icon: e.target.value }; updateSectionData(sec.id, 'requirements', items); }} placeholder="Search icons..." className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[10px]" />
                                            <datalist id={iconListId}>{UMRAH_VISA_ICON_OPTIONS.map((icon) => <option key={icon} value={icon} />)}</datalist>
                                          </div>
                                          <label className="block text-[9px] font-bold text-gray-500">TITLE<input type="text" value={item.title || ''} onChange={(e) => { const items = [...(sec.data?.requirements || DEFAULT_UMRAH_VISA_REQUIREMENTS)]; items[itemIndex] = { ...(items[itemIndex] || item), title: e.target.value }; updateSectionData(sec.id, 'requirements', items); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-normal" /></label>
                                          <label className="block text-[9px] font-bold text-gray-500">DESCRIPTION<textarea rows={2} value={item.description || ''} onChange={(e) => { const items = [...(sec.data?.requirements || DEFAULT_UMRAH_VISA_REQUIREMENTS)]; items[itemIndex] = { ...(items[itemIndex] || item), description: e.target.value }; updateSectionData(sec.id, 'requirements', items); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-normal" /></label>
                                          <button type="button" aria-label={`Remove requirement ${itemIndex + 1}`} onClick={() => { const items = [...(sec.data?.requirements || DEFAULT_UMRAH_VISA_REQUIREMENTS)]; items.splice(itemIndex, 1); updateSectionData(sec.id, 'requirements', items); }} className="mt-5 flex h-7 w-7 items-center justify-center rounded-md bg-red-50 text-red"><Trash2 className="h-3.5 w-3.5" /></button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                                <label className="block text-[9px] font-bold text-gray-500">
                                  IMPORTANT NOTES (one note per line)
                                  <textarea
                                    rows={4}
                                    value={(sec.data?.importantNotes || [
                                      'The Umrah visa & E Waiver visa process is online; no need to submit the passport physically.',
                                      'British Haj Travel is the Ministry of Umrah & Hajj approved Umrah visa agency in UK.',
                                      'Females above the age of 60 can perform Umrah without a Mahram.',
                                      'All non-UK passport holders must be resident in the UK.',
                                    ]).join('\n')}
                                    onChange={(e) => updateSectionData(sec.id, 'importantNotes', e.target.value.split('\n').filter(Boolean))}
                                    className="mt-0.5 w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-normal"
                                  />
                                </label>
                              </div>
                            )}

                            {sec.type === 'Umrah Visa Services Overview' && (
                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">
                                <span className="text-[11px] font-extrabold text-primary uppercase">Umrah Visa Services Overview</span>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                  {[
                                    ['title', 'TITLE', 'British Haj Travel Limited – Umrah Visa Services'],
                                    ['subtitle', 'SUBTITLE', 'Approved by Ministry of Hajj / Umrah | Saudi Arabia Visa Services Overview'],
                                    ['image', 'DOCUMENT IMAGE URL', '/img/saudi-visa-2.webp'],
                                  ].map(([field, label, placeholder]) => (
                                    <label key={field} className="block text-[9px] font-bold text-gray-500">{label}
                                      <input type="text" value={sec.data?.[field] || ''} placeholder={placeholder} onChange={(e) => updateSectionData(sec.id, field, e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px] font-normal" />
                                    </label>
                                  ))}
                                </div>
                                <div className="border-t border-slate-100 pt-3">
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-[9px] font-extrabold text-gray-500 uppercase">SERVICE TABLE ROWS</span>
                                    <button type="button" onClick={() => updateSectionData(sec.id, 'rows', [...(sec.data?.rows || []), ['New service', 'Add service details']])} className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[10px] font-bold text-white"><Plus className="h-3 w-3" /> Add row</button>
                                  </div>
                                  <div className="space-y-2">
                                    {(sec.data?.rows || []).map((row: any, rowIndex: number) => (
                                      <div key={rowIndex} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_28px] gap-2">
                                        <input type="text" value={row[0] || ''} placeholder="Service label" onChange={(e) => { const rows = [...(sec.data?.rows || [])]; rows[rowIndex] = [e.target.value, rows[rowIndex]?.[1] || '']; updateSectionData(sec.id, 'rows', rows); }} className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px]" />
                                        <input type="text" value={row[1] || ''} placeholder="Service details" onChange={(e) => { const rows = [...(sec.data?.rows || [])]; rows[rowIndex] = [rows[rowIndex]?.[0] || '', e.target.value]; updateSectionData(sec.id, 'rows', rows); }} className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px]" />
                                        <button type="button" aria-label={`Remove service row ${rowIndex + 1}`} onClick={() => { const rows = [...(sec.data?.rows || [])]; rows.splice(rowIndex, 1); updateSectionData(sec.id, 'rows', rows); }} className="flex h-7 w-7 items-center justify-center rounded-md bg-red-50 text-red"><Trash2 className="h-3.5 w-3.5" /></button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}

                            {sec.type === 'UK-GLOBAL HAJJ GUIDE 2027' && (
                              <div className="mt-2 flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                                  <div>
                                    <p className="text-xs font-extrabold uppercase text-[#020e43]">UK-GLOBAL HAJJ GUIDE 2027</p>
                                    <p className="mt-1 text-[11px] text-slate-500">Select only the image cards this section should show. Each card's URL is managed separately.</p>
                                  </div>
                                  <Link href="/admin/hajj-guide" target="_blank" className="rounded-lg bg-[#020e43] px-3 py-2 text-[11px] font-bold text-white">Manage Hajj Guide Grids</Link>
                                </div>
                                <label className="text-[11px] font-bold text-[#020e43]">Section heading
                                  <input type="text" value={sec.data?.title ?? 'UK-GLOBAL HAJJ GUIDE 2027'} onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                                </label>
                                <p className="text-[11px] font-semibold text-slate-500">Selected: {(Array.isArray(sec.data?.selectedGridIds) ? sec.data.selectedGridIds : []).length}</p>
                                {hajjGuideGridError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-[11px] text-red-700">{hajjGuideGridError}</p>}
                                <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                  {hajjGuideGridOptions.map((card) => {
                                    const ids = Array.isArray(sec.data?.selectedGridIds) ? sec.data.selectedGridIds.map(Number) : [];
                                    return <label key={card.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                                      <input type="checkbox" checked={ids.includes(card.id)} onChange={(e) => updateSectionData(sec.id, 'selectedGridIds', e.target.checked ? [...ids, card.id] : ids.filter((id: number) => id !== card.id))} className="h-4 w-4 shrink-0 accent-[#020e43]" />
                                      {card.imageUrl ? <img src={card.imageUrl} alt="" className="h-10 w-12 shrink-0 rounded bg-white object-contain" /> : <span className="flex h-10 w-12 shrink-0 items-center justify-center rounded bg-slate-200 text-[9px]">Image</span>}
                                      <span className="min-w-0"><span className="block break-words font-semibold text-[#020e43]">{card.title}</span><span className="text-[10px] text-slate-500">{card.status === 'published' ? 'Published' : 'Draft (not visible)'}</span></span>
                                    </label>;
                                  })}
                                </div>
                                {!hajjGuideGridOptions.length && !hajjGuideGridError && <p className="text-[11px] text-slate-500">No grid cards yet. Create them under Guides &gt; Hajj Guide Grids.</p>}
                                <p className="text-[11px] text-slate-500">Only checked, published cards appear on the frontend. Display order comes from Hajj Guide Grids, not checkbox order.</p>
                              </div>
                            )}

                            {sec.type === 'Guide' && (
                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">
                                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                  <div>
                                    <span className="text-[11px] font-extrabold text-primary uppercase">Guide step cards</span>
                                    <p className="mt-1 text-[10px] text-gray-500">Choose a Lucide SVG icon, edit the step content, and set the destination slug.</p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const steps = Array.isArray(sec.data?.steps) ? [...sec.data.steps] : [...DEFAULT_GUIDE_STEPS];
                                      steps.push({ number: steps.length + 1, icon: 'FileText', title: `New Step ${steps.length + 1}`, detail: 'Add step details...', buttonLabel: sec.data?.buttonLabel || 'Learn More', slug: '#' });
                                      updateSectionData(sec.id, 'steps', steps);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[10px] font-bold text-white"
                                  ><Plus className="h-3 w-3" /> Add step</button>
                                </div>
                                <label className="block text-[9px] font-bold text-gray-500">GUIDE CATEGORY
                                  <select value={sec.data?.guideCategory || ''} onChange={(e) => { const value = e.target.value as GuideCategory; setGuideCategory(value); updateSectionData(sec.id, 'guideCategory', value); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]">
                                    <option value="">Select category</option>
                                    <option value="hajj">Hajj Guides</option>
                                    <option value="umrah">Umrah Guides</option>
                                  </select>
                                </label>
                                {sec.data?.guideCategory && (
                                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                    <p className="mb-2 text-[9px] font-extrabold uppercase text-gray-500">SELECT GUIDES TO DISPLAY</p>
                                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                      {guideOptions.filter((guide) => guide.guideCategory === sec.data?.guideCategory).map((guide) => {
                                        const selected = Array.isArray(sec.data?.guideIds) && sec.data.guideIds.includes(guide.id);
                                        return (
                                          <label key={guide.id} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-[10px]">
                                            <input type="checkbox" checked={selected} onChange={(e) => { const current = Array.isArray(sec.data?.guideIds) ? sec.data.guideIds : []; updateSectionData(sec.id, 'guideIds', e.target.checked ? [...current, guide.id] : current.filter((id: number) => id !== guide.id)); }} />
                                            <span className="font-semibold text-slate-700">{guide.title}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                    {guideOptions.filter((guide) => guide.guideCategory === sec.data?.guideCategory).length === 0 && <p className="text-[10px] text-gray-500">Create a guide in the selected category first.</p>}
                                  </div>
                                )}
                                <label className="block text-[9px] font-bold text-gray-500">DEFAULT BUTTON LABEL
                                  <input type="text" value={sec.data?.buttonLabel || 'Learn More'} onChange={(e) => updateSectionData(sec.id, 'buttonLabel', e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px]" />
                                </label>
                                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                                  {(Array.isArray(sec.data?.steps) ? sec.data.steps : DEFAULT_GUIDE_STEPS).map((step: any, stepIndex: number, allSteps: any[]) => (
                                    <div key={stepIndex} className="relative rounded-lg border border-slate-200 bg-slate-50 p-3">
                                      <button type="button" onClick={() => updateSectionData(sec.id, 'steps', allSteps.filter((_, index) => index !== stepIndex))} className="absolute right-2 top-2 rounded bg-red-50 p-1 text-red" title="Remove guide step"><Trash2 className="h-3.5 w-3.5" /></button>
                                      <div className="grid grid-cols-[80px_1fr] gap-2 pr-8">
                                        <label className="block text-[9px] font-bold text-gray-500">STEP NO.
                                          <input type="number" min="1" value={step.number || stepIndex + 1} onChange={(e) => { const steps = [...allSteps]; steps[stepIndex] = { ...steps[stepIndex], number: e.target.value }; updateSectionData(sec.id, 'steps', steps); }} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                        </label>
                                        <label className="block text-[9px] font-bold text-gray-500">SVG ICON
                                          <select value={step.icon || 'FileText'} onChange={(e) => { const steps = [...allSteps]; steps[stepIndex] = { ...steps[stepIndex], icon: e.target.value }; updateSectionData(sec.id, 'steps', steps); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[11px]">
                                            {GUIDE_ICON_OPTIONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                                          </select>
                                        </label>
                                      </div>
                                      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                                        <label className="block text-[9px] font-bold text-gray-500">TITLE
                                          <input type="text" value={step.title || ''} onChange={(e) => { const steps = [...allSteps]; steps[stepIndex] = { ...steps[stepIndex], title: e.target.value }; updateSectionData(sec.id, 'steps', steps); }} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                        </label>
                                        <label className="block text-[9px] font-bold text-gray-500">LEARN MORE SLUG
                                          <input type="text" value={step.slug || ''} placeholder="/your-page" onChange={(e) => { const steps = [...allSteps]; steps[stepIndex] = { ...steps[stepIndex], slug: e.target.value }; updateSectionData(sec.id, 'steps', steps); }} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                        </label>
                                      </div>
                                      <label className="mt-2 block text-[9px] font-bold text-gray-500">DETAIL
                                        <textarea rows={2} value={step.detail || step.description || ''} onChange={(e) => { const steps = [...allSteps]; steps[stepIndex] = { ...steps[stepIndex], detail: e.target.value }; updateSectionData(sec.id, 'steps', steps); }} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                      </label>
                                      <label className="mt-2 block text-[9px] font-bold text-gray-500">BUTTON LABEL
                                        <input type="text" value={step.buttonLabel || ''} placeholder={sec.data?.buttonLabel || 'Learn More'} onChange={(e) => { const steps = [...allSteps]; steps[stepIndex] = { ...steps[stepIndex], buttonLabel: e.target.value }; updateSectionData(sec.id, 'steps', steps); }} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                      </label>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {sec.type === 'Umrah Visa Document Guide' && (
                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">
                                <span className="text-[11px] font-extrabold text-primary uppercase">Document / Passport Correct Format</span>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <label className="block text-[9px] font-bold text-gray-500">TITLE (HTML ALLOWED)
                                    <input type="text" value={sec.data?.title || ''} placeholder="Document / Passport Correct Format" onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px]" />
                                  </label>
                                  <label className="block text-[9px] font-bold text-gray-500">SUBTITLE
                                    <input type="text" value={sec.data?.subtitle || ''} placeholder="Please check the examples below..." onChange={(e) => updateSectionData(sec.id, 'subtitle', e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px]" />
                                  </label>
                                </div>
                                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                                  <span className="text-[9px] font-extrabold text-gray-500 uppercase">EXAMPLE CARDS</span>
                                  <button type="button" onClick={() => updateSectionData(sec.id, 'cards', [...(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS), { image: '/img/saudi-visa-2.webp', tone: 'bad', title: 'New example', bullets: ['Add guidance'] }])} className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[10px] font-bold text-white"><Plus className="h-3 w-3" /> Add card</button>
                                </div>
                                <div className="space-y-2">
                                  {(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS).map((card: any, cardIndex: number) => (
                                    <div key={cardIndex} className="grid grid-cols-1 md:grid-cols-[1.4fr_100px_1fr_1fr_28px] gap-2 rounded-lg border border-slate-200 p-2">
                                      <ImageUploadWidget value={card.image || ''} onChange={(url) => { const cards = [...(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS)]; cards[cardIndex] = { ...(cards[cardIndex] || card), image: url }; updateSectionData(sec.id, 'cards', cards); }} subfolder="sections" compact />
                                      <select value={card.tone || 'bad'} onChange={(e) => { const cards = [...(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS)]; cards[cardIndex] = { ...(cards[cardIndex] || card), tone: e.target.value }; updateSectionData(sec.id, 'cards', cards); }} className="rounded-md border border-slate-300 px-2 py-1.5 text-[10px]"><option value="good">Good</option><option value="bad">Warning</option></select>
                                      <input type="text" value={card.title || ''} placeholder="Card title" onChange={(e) => { const cards = [...(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS)]; cards[cardIndex] = { ...(cards[cardIndex] || card), title: e.target.value }; updateSectionData(sec.id, 'cards', cards); }} className="rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                      <textarea rows={2} value={(card.bullets || []).join('\n')} placeholder="One bullet per line" onChange={(e) => { const cards = [...(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS)]; cards[cardIndex] = { ...(cards[cardIndex] || card), bullets: e.target.value.split('\n').filter(Boolean) }; updateSectionData(sec.id, 'cards', cards); }} className="rounded-md border border-slate-300 px-2 py-1.5 text-[11px]" />
                                      <button type="button" aria-label={`Remove example card ${cardIndex + 1}`} onClick={() => { const cards = [...(sec.data?.cards || DEFAULT_UMRAH_VISA_DOCUMENT_CARDS)]; cards.splice(cardIndex, 1); updateSectionData(sec.id, 'cards', cards); }} className="flex h-7 w-7 items-center justify-center rounded-md bg-red-50 text-red"><Trash2 className="h-3.5 w-3.5" /></button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {(sec.type === 'ProcessStepsSection' || sec.type === 'Visa Process Steps' || sec.type === '3 Easy Steps') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    📝 Visa Process Timeline Steps & Contact Info Manager

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentSteps = [...((sec.data?.steps && Array.isArray(sec.data.steps)) ? sec.data.steps : [

                                        { number: 1, title: "Apply & Share Your Details", description: "Fill out our quick application form and share your travel details. Our team will review your requirements and guide you on the best Saudi visa option for your needs." },

                                        { number: 2, title: "Submit Required Documents", description: "Provide the necessary documents such as your passport and photos. We'll verify everything and ensure your application meets all Saudi visa requirements." },

                                        { number: 3, title: "Sit Back & Get Your Visa", description: "We handle the complete visa processing on your behalf. Once approved, your Saudi visa will be delivered to you quickly and securely." }

                                      ])];

                                      currentSteps.push({

                                        number: currentSteps.length + 1,

                                        title: `New Step ${currentSteps.length + 1}`,

                                        description: "Step details description..."

                                      });

                                      updateSectionData(sec.id, 'steps', currentSteps);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add New Step Card

                                  </button>

                                </div>



                                <div className="grid grid-cols-2 gap-8">

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">EMAIL CONTACT</label>

                                    <input

                                      type="text"

                                      value={sec.data?.email || 'saudivisa@britishhajjtravel.com'}

                                      onChange={(e) => updateSectionData(sec.id, 'email', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                    />

                                  </div>
                                  <div>
                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">SECTION BACKGROUND IMAGE</label>
                                    <ImageUploadWidget
                                      value={sec.data?.backgroundImage || ''}
                                      onChange={(url) => updateSectionData(sec.id, 'backgroundImage', url)}
                                      subfolder="sections"
                                      compact
                                    />
                                    <span className="mt-1 block text-[10px] text-gray-500">Upload a JPG, PNG, or WebP image used behind the process steps.</span>
                                  </div>

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">PHONE CONTACT</label>

                                    <input

                                      type="text"

                                      value={sec.data?.phone || '+44 177 2252 996'}

                                      onChange={(e) => updateSectionData(sec.id, 'phone', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                    />

                                  </div>

                                </div>



                                {/* Step Cards CRUD */}

                                {((sec.data?.steps && Array.isArray(sec.data.steps) && sec.data.steps.length > 0) ? sec.data.steps : [

                                  { number: 1, title: "Apply & Share Your Details", description: "Fill out our quick application form and share your travel details. Our team will review your requirements and guide you on the best Saudi visa option for your needs." },

                                  { number: 2, title: "Submit Required Documents", description: "Provide the necessary documents such as your passport and photos. We'll verify everything and ensure your application meets all Saudi visa requirements." },

                                  { number: 3, title: "Sit Back & Get Your Visa", description: "We handle the complete visa processing on your behalf. Once approved, your Saudi visa will be delivered to you quickly and securely." }

                                ]).map((st: any, stIdx: number, allSteps: any[]) => (

                                  <div key={stIdx} className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 flex flex-col gap-2">

                                    <div className="flex justify-between items-center">

                                      <span className="text-xs font-bold text-slate-800">STEP CARD #{stIdx + 1}</span>

                                      <button

                                        onClick={() => {

                                          const currentSteps = [...allSteps];

                                          currentSteps.splice(stIdx, 1);

                                          updateSectionData(sec.id, 'steps', currentSteps);

                                        }}

                                        className="border-0 bg-red-100 text-red rounded p-2 text-xs cursor-pointer hover:bg-red-200 transition-colors flex items-center gap-1 font-semibold"

                                        title="Remove Step"

                                      >

                                        <Trash2 className="w-3 h-3" /> Step

                                      </button>

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">STEP TITLE</label>

                                      <input

                                        type="text"

                                        value={st.title || ''}

                                        onChange={(e) => {

                                          const currentSteps = [...allSteps];

                                          currentSteps[stIdx] = { ...currentSteps[stIdx], title: e.target.value };

                                          updateSectionData(sec.id, 'steps', currentSteps);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-bold"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">STEP DESCRIPTION</label>

                                      <textarea

                                        rows={2}

                                        value={st.description || ''}

                                        onChange={(e) => {

                                          const currentSteps = [...allSteps];

                                          currentSteps[stIdx] = { ...currentSteps[stIdx], description: e.target.value };

                                          updateSectionData(sec.id, 'steps', currentSteps);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px] font-sans"

                                      />

                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}



                            {sec.type === 'Flight & Accommodation' && (
                              <div className="mt-1 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                  <span className="text-[11px] font-extrabold uppercase text-primary">Flight &amp; Accommodation Details</span>
                                </div>
                                {[
                                  ['flight', 'FLIGHT DETAILS', [['title', 'Panel title'], ['subtitle', 'Panel subtitle'], ['airline', 'Airline'], ['departure', 'Departure date'], ['returnDate', 'Return date'], ['duration', 'Duration']]],
                                  ['accommodation', 'ACCOMMODATION', [['title', 'Panel title'], ['subtitle', 'Panel subtitle'], ['makkah', 'Makkah hotel'], ['madinah', 'Madinah hotel'], ['transport', 'Transport'], ['transportSubtitle', 'Transport subtitle'], ['tentLocation', 'Tent location']]],
                                ].map(([group, heading, fields]: any) => (
                                  <div key={group} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                    <span className="mb-2 block text-[10px] font-extrabold uppercase text-slate-600">{heading}</span>
                                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                      {fields.map(([field, label]: string[]) => (
                                        <label key={field} className="block text-[9px] font-bold text-gray-500">{label}
                                          <input type="text" value={sec.data?.[group]?.[field] || ''} onChange={(e) => updateSectionData(sec.id, group, { ...(sec.data?.[group] || {}), [field]: e.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]" />
                                        </label>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                  {['flightIcon', 'accommodationIcon'].map((field) => (
                                    <label key={field} className="block text-[9px] font-bold uppercase text-gray-500">{field === 'flightIcon' ? 'Flight icon' : 'Accommodation icon'}
                                      <input type="text" value={sec.data?.[field] || ''} onChange={(e) => updateSectionData(sec.id, field, e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]" placeholder="Lucide icon name" />
                                    </label>
                                  ))}
                                </div>
                              </div>
                            )}

                            {sec.type === 'Available Seats' && (
                              <div className="mt-1 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                  <div>
                                    <span className="text-[11px] font-extrabold uppercase text-primary">💺 Available Seats Cards Manager</span>
                                    <p className="mt-1 text-[10px] text-gray-500">Add compact availability cards. Airline logos upload to the flights folder.</p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const items = Array.isArray(sec.data?.items) ? [...sec.data.items] : [];
                                      items.push({ logo: '', airline: 'Wizz Air', flightLabel: `Flight ${items.length + 1}`, departure: '', returnDate: '', route: 'LGW - JED', seats: '40 Seats Available', baggage: '32 KG Baggage', price: '£TBC / Person', bookingLabel: 'Book Now', bookingUrl: '/contact' });
                                      updateSectionData(sec.id, 'items', items);
                                    }}
                                    className="rounded-md bg-primary px-3 py-1.5 text-[11px] font-bold text-white"
                                  >+ Add Seat Card</button>
                                </div>
                                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                                  {(Array.isArray(sec.data?.items) ? sec.data.items : []).map((item: any, itemIndex: number, allItems: any[]) => (
                                    <div key={itemIndex} className="relative rounded-lg border border-slate-200 bg-slate-50 p-3">
                                      <button type="button" onClick={() => updateSectionData(sec.id, 'items', allItems.filter((_, index) => index !== itemIndex))} className="absolute right-2 top-2 rounded bg-red-50 p-1 text-red" title="Remove seat card"><Trash2 className="h-3.5 w-3.5" /></button>
                                      <div className="mb-2 flex items-center gap-3 pr-8">
                                        <ImageUploadWidget value={item.logo || ''} onChange={(url) => { const updated = [...allItems]; updated[itemIndex] = { ...updated[itemIndex], logo: url }; updateSectionData(sec.id, 'items', updated); }} subfolder="flights" compact hideManualUrl />
                                        <span className="text-xs font-extrabold uppercase text-slate-700">Seat card #{itemIndex + 1}</span>
                                      </div>
                                      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                                        {[
                                          ['AIRLINE', 'airline', 'Wizz Air'], ['FLIGHT LABEL', 'flightLabel', 'Flight 1'],
                                          ['DEPART DATE', 'departure', '18 Dec 2025'], ['RETURN DATE', 'returnDate', '02 Jan 2026'],
                                          ['OUTBOUND ROUTE', 'route', 'LGW - JED'], ['SEATS AVAILABLE', 'seats', '40 Seats Available'],
                                          ['BAGGAGE', 'baggage', '32 KG Baggage'], ['FARE', 'price', '£TBC / Person'],
                                          ['BUTTON LABEL', 'bookingLabel', 'Book Now'], ['BOOKING URL', 'bookingUrl', '/contact'],
                                        ].map(([label, key, placeholder]) => (
                                          <label key={key} className="text-[9px] font-bold text-slate-600">
                                            {label}
                                            <input type="text" value={item[key] || ''} placeholder={placeholder} onChange={(e) => { const updated = [...allItems]; updated[itemIndex] = { ...updated[itemIndex], [key]: e.target.value }; updateSectionData(sec.id, 'items', updated); }} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-normal text-slate-800 outline-none focus:border-primary" />
                                          </label>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {(sec.type === 'Available Flights Grid' || sec.type === 'Flights Cards') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center">

                                  <span className="text-[11px] font-extrabold text-primary uppercase">

                                    ✈️ Available Flights & Fares Cards Manager

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                      currentFlights.push({

                                        code: "SV",

                                        name: "Saudi Arabian Airlines",

                                        operatedBy: "Operated By Saudia",

                                        originCode: "YYZ",

                                        originCity: "London",

                                        destCode: "JED",

                                        destCity: "Jeddah",

                                        time: "16:45",

                                        price: "£ 1,450.00"

                                      });

                                      updateSectionData(sec.id, 'items', currentFlights);

                                    }}

                                    className="bg-primary text-white border-none rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer"

                                  >

                                    + Add Flight Card

                                  </button>

                                </div>



                                {getFlightsOrDefault(sec.data?.items).map((fl: any, fIdx: number) => (

                                  <div key={fIdx} className="bg-slate-50 border border-slate-200 shadow-sm rounded-xl p-3 md:p-4 flex flex-col gap-3 relative mt-2 group">

                                    <div className="flex items-center justify-between border-b border-slate-200 pb-2 pr-10">
                                      <div>
                                        <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">Flight card {fIdx + 1}</h3>
                                        <p className="text-[10px] text-gray-500">Complete the compact fields below</p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        {fl.bookingUrl && (
                                          <a
                                            href={fl.bookingUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2 py-1 text-[10px] font-bold text-blue-700 hover:bg-blue-600 hover:text-white"
                                            title="Preview flight detail / booking page"
                                          >
                                            <Eye className="w-3 h-3" /> Preview
                                          </a>
                                        )}
                                        <span className="rounded-full bg-blue-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-primary">Editable</span>
                                      </div>
                                    </div>

                                    <div className="absolute top-2 right-2">

                                      <button

                                        onClick={() => {

                                          const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                          currentFlights.splice(fIdx, 1);

                                          updateSectionData(sec.id, 'items', currentFlights);

                                        }}

                                        className="border-0 bg-red-100/50 text-red hover:text-red-500 rounded p-1.5 cursor-pointer transition-colors flex items-center"

                                        title="Remove Flight"

                                      >

                                        <Trash2 className="w-4 h-4" />

                                      </button>

                                    </div>



                                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(260px,1.05fr)_minmax(320px,1.35fr)_minmax(150px,.65fr)]">

                                      {/* Left Side: Logo & Airline */}

                                      <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3">

                                        <div className="w-16 shrink-0 pt-1">
                                          <ImageUploadWidget
                                            value={fl.logo || ''}
                                            onChange={(url) => updateFlightField(sec.id, fIdx, 'logo', url)}
                                            subfolder="flights"
                                            compact={true}
                                            hideManualUrl={true}
                                          />
                                        </div>

                                        <div className="w-14 h-14 bg-gray-300 text-white rounded flex items-center justify-center font-bold text-sm shrink-0">

                                          <input

                                            type="text"

                                            value={fl.code || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], code: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="bg-gray-300 text-white text-center w-full font-bold outline-none placeholder:text-white uppercase"

                                            placeholder="PIA"

                                            title="Airline Code"

                                          />

                                        </div>

                                        <div className="flex flex-col gap-1.5 w-full min-w-0 pt-1">
                                          <label className="text-[10px] font-bold uppercase tracking-wide text-gray-500">
                                            Card badge
                                            <input
                                              type="text"
                                              value={fl.badgeText || ''}
                                              onChange={(e) => updateFlightField(sec.id, fIdx, 'badgeText', e.target.value)}
                                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-primary"
                                              placeholder="1A/E"
                                            />
                                          </label>

                                          <input

                                            type="text"

                                            value={fl.name || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], name: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="font-bold text-slate-800 text-sm border-b border-transparent hover:border-slate-300 focus:border-primary outline-none transition-colors w-full bg-transparent p-0"

                                            placeholder="Airline Name"

                                            title="Airline Name"

                                          />

                                          <input

                                            type="text"

                                            value={fl.operatedBy || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], operatedBy: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="text-xs text-gray-500 border-b border-transparent hover:border-slate-300 focus:border-primary outline-none transition-colors w-full bg-transparent p-0"

                                            placeholder="Operated By..."

                                            title="Operated By"

                                          />

                                        </div>

                                      </div>



                                      {/* Middle: Route & Time */}

                                      <div className="flex items-center justify-between w-full gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3">

                                        <div className="flex flex-col items-center flex-1">

                                          <input

                                            type="text"

                                            value={fl.originCode || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], originCode: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="font-bold text-lg text-slate-800 text-center w-16 border-b border-transparent hover:border-slate-300 focus:border-primary outline-none bg-transparent p-0 uppercase"

                                            placeholder="LHR"

                                            title="Origin Code"

                                          />

                                          <input

                                            type="text"

                                            value={fl.originCity || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], originCity: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="text-xs text-soft-ink text-center w-20 border-b border-transparent hover:border-slate-300 focus:border-primary outline-none bg-transparent mt-0.5 p-0"

                                            placeholder="London"

                                            title="Origin City"

                                          />

                                        </div>



                                        <div className="flex-1 flex items-center justify-center relative px-2 min-w-[40px]">

                                          <div className="w-full border-t border-dashed border-slate-300 absolute top-1/2 -translate-y-1/2"></div>

                                          <div className="w-6 h-6 rounded-full bg-blue-50 text-blue-400 flex items-center justify-center relative z-10">

                                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" /></svg>

                                          </div>

                                        </div>



                                        <div className="flex flex-col items-center flex-1">

                                          <input

                                            type="text"

                                            value={fl.destCode || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], destCode: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="font-bold text-lg text-slate-800 text-center w-16 border-b border-transparent hover:border-slate-300 focus:border-primary outline-none bg-transparent p-0 uppercase"

                                            placeholder="JED"

                                            title="Destination Code"

                                          />

                                          <input

                                            type="text"

                                            value={fl.destCity || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], destCity: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="text-xs text-soft-ink text-center w-20 border-b border-transparent hover:border-slate-300 focus:border-primary outline-none bg-transparent mt-0.5 p-0"

                                            placeholder="Jeddah"

                                            title="Destination City"

                                          />

                                        </div>



                                        <div className="w-px h-10 bg-slate-200 mx-2 hidden md:block"></div>



                                        <div className="flex flex-col items-center w-16 shrink-0">

                                          <input

                                            type="text"

                                            value={fl.time || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], time: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="font-bold text-[15px] text-slate-800 text-center w-full border-b border-transparent hover:border-slate-300 focus:border-primary outline-none bg-transparent p-0"

                                            placeholder="14:20"

                                            title="Flight Time"

                                          />

                                          <input

                                            type="text"

                                            value={fl.timeOriginCode || ''}

                                            onChange={(e) => {

                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];

                                              currentFlights[fIdx] = { ...currentFlights[fIdx], timeOriginCode: e.target.value };

                                              updateSectionData(sec.id, 'items', currentFlights);

                                            }}

                                            className="text-[10px] text-gray-500 mt-0.5 uppercase w-full text-center border-b border-transparent hover:border-slate-300 focus:border-primary outline-none bg-transparent p-0"

                                            placeholder={fl.originCode || 'LHR'}

                                            title="Time Origin Code"

                                          />

                                        </div>

                                      </div>



                                      {/* Right Side: Price & Button */}

                                      <div className="flex flex-col items-end justify-center w-full gap-1.5 rounded-lg border border-slate-200 bg-white p-3">

                                        <label className="w-full text-[10px] font-bold uppercase tracking-wide text-gray-500">
                                          Fare
                                          <select
                                            value={String(fl.price || '').toUpperCase() === 'TBC' ? 'tbc' : 'numeric'}
                                            onChange={(e) => {
                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];
                                              currentFlights[fIdx] = { ...currentFlights[fIdx], price: e.target.value === 'tbc' ? 'TBC' : '' };
                                              updateSectionData(sec.id, 'items', currentFlights);
                                            }}
                                            className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                                          >
                                            <option value="numeric">Numeric price</option>
                                            <option value="tbc">TBC</option>
                                          </select>
                                          <input
                                            type="text"
                                            value={fl.price || ''}
                                            disabled={String(fl.price || '').toUpperCase() === 'TBC'}
                                            onChange={(e) => {
                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];
                                              currentFlights[fIdx] = { ...currentFlights[fIdx], price: e.target.value };
                                              updateSectionData(sec.id, 'items', currentFlights);
                                            }}
                                            className="mt-1 w-full border-b border-slate-300 bg-transparent p-0 text-right text-lg font-bold text-slate-900 outline-none focus:border-primary md:text-xl"
                                            placeholder="£ 1,250.00"
                                            title="Price"
                                          />
                                        </label>

                                        <label className="w-full text-[10px] font-bold uppercase tracking-wide text-gray-500">
                                          Booking URL
                                          <input
                                            type="text"
                                            value={fl.bookingUrl || ''}
                                            onChange={(e) => {
                                              const currentFlights = [...getFlightsOrDefault(sec.data?.items)];
                                              currentFlights[fIdx] = { ...currentFlights[fIdx], bookingUrl: e.target.value };
                                              updateSectionData(sec.id, 'items', currentFlights);
                                            }}

                                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs font-normal text-slate-700 outline-none focus:border-primary"
                                            placeholder="/airline-tickets-booking"
                                            title="Booking URL"
                                          />
                                        </label>

                                      </div>

                                    </div>



                                    <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                                      <div className="mb-2 flex items-center justify-between">
                                        <div>
                                          <h4 className="text-xs font-extrabold uppercase tracking-wide text-primary">Detailed itinerary</h4>
                                          <p className="text-[10px] text-gray-500">Dates, legs, classes and layovers</p>
                                        </div>
                                      </div>
                                      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                                        {[
                                          { label: 'OUT DATE FROM', path: 'outbound.date', placeholder: '', inputType: 'date' },
                                          { label: 'OUT DATE TO', path: 'outbound.dateEnd', placeholder: '', inputType: 'date' },
                                          { label: 'OUT 1 CLASS', path: 'outbound.first.className', placeholder: '1A/E' },
                                          { label: 'OUT 1 CODE', path: 'outbound.first.code', placeholder: 'LHR' },
                                          { label: 'OUT 1 CITY', path: 'outbound.first.city', placeholder: 'London' },
                                          { label: 'OUT 1 TIME', path: 'outbound.first.time', placeholder: '', inputType: 'time' },
                                          { label: 'OUT 1 FLIGHT', path: 'outbound.first.flightNumber', placeholder: 'PK 782' },
                                          { label: 'OUT VIA CODE', path: 'outbound.via.code', placeholder: 'CAI' },
                                          { label: 'OUT VIA CITY', path: 'outbound.via.city', placeholder: 'Cairo' },
                                          { label: 'OUT VIA ARRIVAL', path: 'outbound.via.arrivalTime', placeholder: '', inputType: 'time' },
                                          { label: 'OUT VIA DEPART', path: 'outbound.via.departureTime', placeholder: '', inputType: 'time' },
                                          { label: 'OUT 2 FLIGHT', path: 'outbound.via.flightNumber', placeholder: 'MS 782' },
                                          { label: 'OUT 2 CLASS', path: 'outbound.via.className', placeholder: '1A/E' },
                                          { label: 'OUT FINAL CODE', path: 'outbound.second.code', placeholder: 'JED' },
                                          { label: 'OUT FINAL CITY', path: 'outbound.second.city', placeholder: 'Jeddah' },
                                          { label: 'OUT FINAL TIME', path: 'outbound.second.time', placeholder: '', inputType: 'time' },
                                          { label: 'OUT FINAL FLIGHT', path: 'outbound.second.flightNumber', placeholder: 'MS 663' },
                                          { label: 'OUT FINAL CLASS', path: 'outbound.second.className', placeholder: '1A/E' },
                                          { label: 'OUT LAYOVER', path: 'outbound.layoverText', placeholder: 'Layover in Cairo' },
                                          { label: 'OUT DURATION', path: 'outbound.layoverDuration', placeholder: '5h 00m' },
                                          { label: 'RET DATE', path: 'return.date', placeholder: '', inputType: 'date' },
                                          { label: 'RET 1 CLASS', path: 'return.first.className', placeholder: '1A/E' },
                                          { label: 'RET 1 CODE', path: 'return.first.code', placeholder: 'MED' },
                                          { label: 'RET 1 CITY', path: 'return.first.city', placeholder: 'Madinah' },
                                          { label: 'RET 1 TIME', path: 'return.first.time', placeholder: '', inputType: 'time' },
                                          { label: 'RET 1 FLIGHT', path: 'return.first.flightNumber', placeholder: 'MS 694' },
                                          { label: 'RET VIA CODE', path: 'return.via.code', placeholder: 'CAI' },
                                          { label: 'RET VIA CITY', path: 'return.via.city', placeholder: 'Cairo' },
                                          { label: 'RET VIA ARRIVAL', path: 'return.via.arrivalTime', placeholder: '', inputType: 'time' },
                                          { label: 'RET VIA DEPART', path: 'return.via.departureTime', placeholder: '', inputType: 'time' },
                                          { label: 'RET 2 FLIGHT', path: 'return.via.flightNumber', placeholder: 'MS 694' },
                                          { label: 'RET 2 CLASS', path: 'return.via.className', placeholder: '1A/E' },
                                          { label: 'RET FINAL CODE', path: 'return.second.code', placeholder: 'MAN' },
                                          { label: 'RET FINAL CITY', path: 'return.second.city', placeholder: 'Manchester' },
                                          { label: 'RET FINAL TIME', path: 'return.second.time', placeholder: '', inputType: 'time' },
                                          { label: 'RET FINAL FLIGHT', path: 'return.second.flightNumber', placeholder: 'MS 781' },
                                          { label: 'RET FINAL CLASS', path: 'return.second.className', placeholder: '1A/E' },
                                          { label: 'RET LAYOVER', path: 'return.layoverText', placeholder: 'Layover in Cairo' },
                                          { label: 'RET DURATION', path: 'return.layoverDuration', placeholder: '2h 50m' },
                                          { label: 'AVAILABLE SEATS', path: 'seatsValue', placeholder: 'Confirmed (HK20)' },
                                          { label: 'PRICE NOTE', path: 'priceSubtext', placeholder: 'per person, round trip' },
                                          { label: 'BUTTON TEXT', path: 'bookingLabel', placeholder: 'Select this route' },
                                        ].map((field, fieldIndex) => (
                                          <Fragment key={field.path}>
                                            {fieldIndex === 0 && (
                                              <div className="col-span-2 border-b border-blue-200 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-primary md:col-span-4">
                                                Outbound journey
                                              </div>
                                            )}
                                            {field.path === 'return.date' && (
                                              <div className="col-span-2 mt-2 border-b border-blue-200 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-primary md:col-span-4">
                                                Return journey
                                              </div>
                                            )}
                                            <label className="text-[10px] font-bold text-slate-600">
                                              {field.label}
                                              {field.inputType === 'time' ? (
                                                <select
                                                  value={toTimeInputValue(getFlightField(fl, field.path))}
                                                  onChange={(e) => updateFlightField(sec.id, fIdx, field.path, e.target.value)}
                                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-normal text-slate-800 outline-none focus:border-primary"
                                                >
                                                  <option value="">Select time</option>
                                                  {timeOptions.map((option) => (
                                                    <option key={option.value} value={option.value}>{option.label}</option>
                                                  ))}
                                                </select>
                                              ) : (
                                                <input
                                                  type={field.inputType === 'date' ? 'date' : 'text'}
                                                  value={field.inputType === 'date' ? toDateInputValue(getFlightField(fl, field.path)) : getFlightField(fl, field.path)}
                                                  onChange={(e) => updateFlightField(sec.id, fIdx, field.path, e.target.value)}
                                                  placeholder={field.placeholder}
                                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-normal text-slate-800 outline-none focus:border-primary"
                                                />
                                              )}
                                            </label>
                                          </Fragment>
                                        ))}
                                      </div>
                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}



                            {(sec.type === 'Airlines' || sec.type === 'Hotels' || sec.type === 'Travel Organization' || sec.type === 'Partners Marquee' || sec.type === 'Logo Carousel' || sec.type === 'Airlines Logo Carousel') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 mt-1">

                                <div className="flex justify-between items-center pb-2 border-b border-slate-200">

                                  <span className="text-xs font-extrabold text-primary uppercase">

                                    {sec.type === 'Travel Organization' ? '🏢 TRAVEL ORGANIZATION LOGO CAROUSEL' : sec.type === 'Hotels' ? '🏨 HOTEL LOGO CAROUSEL & PARTNERS MANAGER' : '✈️ AIRLINES LOGO CAROUSEL & PARTNERS MANAGER'}

                                  </span>

                                </div>



                                <div className="grid grid-cols-1 gap-3 border-b border-slate-100 pb-3 md:grid-cols-2">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">VIEW ALL BUTTON LABEL</label>

                                    <input

                                      type="text"

                                      value={sec.data?.viewAllLabel || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'viewAllLabel', e.target.value)}

                                      placeholder={sec.type === 'Hotels' ? 'View All Hotels' : 'View All'}

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">VIEW ALL PAGE SLUG</label>

                                    <input

                                      type="text"

                                      value={sec.data?.viewAllSlug || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'viewAllSlug', e.target.value)}

                                      placeholder={sec.type === 'Hotels' ? '/hotels' : '/flights'}

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 bg-white"

                                    />

                                  </div>

                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">CAROUSEL SPEED (MS)</label>

                                    <input

                                      type="number"

                                      step="1000"

                                      placeholder="35000"

                                      value={sec.data?.speedMs !== undefined ? sec.data.speedMs : 35000}

                                      onChange={(e) => updateSectionData(sec.id, 'speedMs', Number(e.target.value))}

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-slate-600 mb-1">SCROLL DIRECTION</label>

                                    <select

                                      value={sec.data?.direction || 'left'}

                                      onChange={(e) => updateSectionData(sec.id, 'direction', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white"

                                    >

                                      <option value="left">⬅️ Left</option>

                                      <option value="right">➡️ Right</option>

                                    </select>

                                  </div>

                                </div>



                                {/* Multi Logo Uploader & Draggable Grid */}

                                <div className="flex flex-col mt-2">

                                  <div className="flex justify-between items-center mb-3">

                                    <span className="text-[10px] font-bold text-slate-600">

                                      🖼️ Upload & Manage Logos (Drag to reorder)

                                    </span>

                                    <div className="flex gap-2">

                                      <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary hover:bg-white hover:text-primary text-white text-[10px] font-bold cursor-pointer transition-colors">

                                        <Upload className="w-3.5 h-3.5" /> Upload Multiple Logos

                                        <input

                                          type="file"

                                          accept="image/*"

                                          multiple

                                          className="hidden"

                                          onChange={(e) => {

                                            const files = Array.from(e.target.files || []) as File[];

                                            if (files.length === 0) return;

                                            const currentLogos = (sec.data?.logos && Array.isArray(sec.data.logos)) ? [...sec.data.logos] : [

                                              { src: '/img/a-1.png', alt: 'Saudi Airlines' },

                                              { src: '/img/a-2.png', alt: 'Emirates' },

                                              { src: '/img/a-3.png', alt: 'Qatar Airways' },

                                              { src: '/img/a-4.png', alt: 'Turkish Airlines' },

                                              { src: '/img/a-5.png', alt: 'Etihad Airways' },

                                              { src: '/img/a-6.png', alt: 'EgyptAir' },

                                              { src: '/img/a-7.png', alt: 'Royal Jordanian' },

                                              { src: '/img/a-8.png', alt: 'Gulf Air' },

                                              { src: '/img/a-9.png', alt: 'Air UK' },

                                            ];



                                            (async () => {

                                              for (const file of files) {

                                                const url = await uploadFileToFtp(file, 'logos');

                                                if (url) {

                                                  currentLogos.push({ src: url, alt: file.name.replace(/\.[^/.]+$/, "") });

                                                  updateSectionData(sec.id, 'logos', [...currentLogos]);

                                                }

                                              }

                                            })();

                                          }}

                                        />

                                      </label>

                                      <button

                                        type="button"

                                        onClick={() => {

                                          const currentLogos = (sec.data?.logos && Array.isArray(sec.data.logos)) ? [...sec.data.logos] : [

                                            { src: '/img/a-1.png', alt: 'Saudi Airlines' },

                                            { src: '/img/a-2.png', alt: 'Emirates' },

                                            { src: '/img/a-3.png', alt: 'Qatar Airways' },

                                            { src: '/img/a-4.png', alt: 'Turkish Airlines' },

                                            { src: '/img/a-5.png', alt: 'Etihad Airways' },

                                            { src: '/img/a-6.png', alt: 'EgyptAir' },

                                            { src: '/img/a-7.png', alt: 'Royal Jordanian' },

                                            { src: '/img/a-8.png', alt: 'Gulf Air' },

                                            { src: '/img/a-9.png', alt: 'Air UK' },

                                          ];

                                          currentLogos.push({ src: '', alt: 'New Partner' });

                                          updateSectionData(sec.id, 'logos', currentLogos);

                                        }}

                                        className="font-bold cursor-pointer text-slate-900"

                                      >

                                        + Add Logo URL

                                      </button>

                                    </div>

                                  </div>



                                  {/* Logo Cards Grid */}

                                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-4">

                                    {((sec.data?.logos && Array.isArray(sec.data.logos)) ? sec.data.logos : [

                                      { src: '/img/a-1.png', alt: 'Saudi Airlines' },

                                      { src: '/img/a-2.png', alt: 'Emirates' },

                                      { src: '/img/a-3.png', alt: 'Qatar Airways' },

                                      { src: '/img/a-4.png', alt: 'Turkish Airlines' },

                                      { src: '/img/a-5.png', alt: 'Etihad Airways' },

                                      { src: '/img/a-6.png', alt: 'EgyptAir' },

                                      { src: '/img/a-7.png', alt: 'Royal Jordanian' },

                                      { src: '/img/a-8.png', alt: 'Gulf Air' },

                                      { src: '/img/a-9.png', alt: 'Air UK' },

                                    ]).map((logoItem: any, lIdx: number, allLogos: any[]) => (

                                      <div

                                        key={lIdx}

                                        draggable

                                        onDragStart={(e) => {

                                          e.dataTransfer.setData('text/plain', lIdx.toString());

                                        }}

                                        onDragOver={(e) => e.preventDefault()}

                                        onDrop={(e) => {

                                          e.preventDefault();

                                          const draggedIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);

                                          if (isNaN(draggedIdx) || draggedIdx === lIdx) return;

                                          const updated = [...allLogos];

                                          const [reordered] = updated.splice(draggedIdx, 1);

                                          updated.splice(lIdx, 0, reordered);

                                          updateSectionData(sec.id, 'logos', updated);

                                        }}

                                        className="flex flex-col relative bg-white border border-slate-200 rounded-lg p-3 shadow-sm hover:shadow-md transition-shadow gap-2"

                                      >

                                        <div className="flex justify-between items-center mb-1">

                                          <span className="text-[10px] font-bold text-gray-500 tracking-wider">

                                            ⋮⋮ LOGO #{lIdx + 1}

                                          </span>

                                          <button

                                            type="button"

                                            onClick={() => {

                                              const updated = allLogos.filter((_, i) => i !== lIdx);

                                              updateSectionData(sec.id, 'logos', updated);

                                            }}

                                            className="flex items-center justify-center cursor-pointer text-gray-500 hover:text-red-500 transition-colors"

                                            title="Remove logo"

                                          >

                                            <Trash2 className="w-3.5 h-3.5" />

                                          </button>

                                        </div>



                                        {/* Logo Upload & Preview */}

                                        <div className="w-full flex justify-center items-center py-2 bg-slate-50 rounded-md border border-slate-100">

                                          <ImageUploadWidget

                                            value={logoItem.src || ''}

                                            onChange={(url) => {

                                              const updated = [...allLogos];

                                              updated[lIdx] = { ...updated[lIdx], src: url };

                                              updateSectionData(sec.id, 'logos', updated);

                                            }}

                                            subfolder="logos"

                                            compact={true}

                                            hideManualUrl={true}

                                          />

                                        </div>



                                        {/* Alt Text Input */}

                                        <div className="mt-1">

                                          <input

                                            type="text"

                                            placeholder="Airline / Partner Name"

                                            value={logoItem.alt || ''}

                                            onChange={(e) => {

                                              const updated = [...allLogos];

                                              updated[lIdx] = { ...updated[lIdx], alt: e.target.value };

                                              updateSectionData(sec.id, 'logos', updated);

                                            }}

                                            className="w-full text-xs px-2 py-1.5 rounded-md border border-slate-200 focus:border-primary outline-none"

                                          />

                                        </div>

                                      </div>

                                    ))}

                                  </div>

                                </div>

                              </div>

                            )}



                            {/* ── Airlines & Hotels Combined Editor ─────────────────────────────── */}
                            {sec.type === 'Airlines & Hotels' && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-5 mt-1">

                                <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                                  <span className="text-xs font-extrabold text-primary uppercase">✈️🏨 Airlines &amp; Hotels Combined Carousel Manager</span>
                                </div>

                                {/* ── AIRLINE PANEL ── */}
                                <div className="flex flex-col gap-3 p-3 bg-blue-50 border border-blue-200 rounded-xl">

                                  <span className="text-[11px] font-extrabold text-blue-700 uppercase tracking-widest">✈️ Airlines Section</span>

                                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">EYEBROW TEXT</label>
                                      <input type="text" value={sec.data?.airlineEyebrow || ''} onChange={(e) => updateSectionData(sec.id, 'airlineEyebrow', e.target.value)} placeholder="OUR TRUSTED PARTNERS" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">SECTION TITLE</label>
                                      <input type="text" value={sec.data?.airlineTitle || ''} onChange={(e) => updateSectionData(sec.id, 'airlineTitle', e.target.value)} placeholder="Airlines We Sourced Deals From" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">VIEW ALL BUTTON LABEL</label>
                                      <input type="text" value={sec.data?.airlineViewAllLabel || ''} onChange={(e) => updateSectionData(sec.id, 'airlineViewAllLabel', e.target.value)} placeholder="View All Flights" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">VIEW ALL PAGE SLUG</label>
                                      <input type="text" value={sec.data?.airlineViewAllSlug || ''} onChange={(e) => updateSectionData(sec.id, 'airlineViewAllSlug', e.target.value)} placeholder="/flights" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">CAROUSEL SPEED (MS)</label>
                                      <input type="number" step="1000" placeholder="30000" value={sec.data?.airlineSpeedMs !== undefined ? sec.data.airlineSpeedMs : 30000} onChange={(e) => updateSectionData(sec.id, 'airlineSpeedMs', Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">SCROLL DIRECTION</label>
                                      <select value={sec.data?.airlineDirection || 'left'} onChange={(e) => updateSectionData(sec.id, 'airlineDirection', e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white">
                                        <option value="left">⬅️ Left</option>
                                        <option value="right">➡️ Right</option>
                                      </select>
                                    </div>
                                  </div>

                                  {/* Airline Logos */}
                                  <div className="flex flex-col mt-1">
                                    <div className="flex justify-between items-center mb-3">
                                      <span className="text-[10px] font-bold text-slate-600">🖼️ Airline Logos (Drag to reorder)</span>
                                      <div className="flex gap-2">
                                        <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary hover:bg-white hover:text-primary text-white text-[10px] font-bold cursor-pointer transition-colors">
                                          <Upload className="w-3.5 h-3.5" /> Upload Logos
                                          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => {
                                            const files = Array.from(e.target.files || []) as File[];
                                            if (files.length === 0) return;
                                            const currentLogos = Array.isArray(sec.data?.airlineLogos) ? [...sec.data.airlineLogos] : [];
                                            (async () => {
                                              for (const file of files) {
                                                const url = await uploadFileToFtp(file, 'logos');
                                                if (url) { currentLogos.push({ src: url, alt: file.name.replace(/\.[^/.]+$/, '') }); updateSectionData(sec.id, 'airlineLogos', [...currentLogos]); }
                                              }
                                            })();
                                          }} />
                                        </label>
                                        <button type="button" onClick={() => { const l = Array.isArray(sec.data?.airlineLogos) ? [...sec.data.airlineLogos] : []; l.push({ src: '', alt: 'New Airline' }); updateSectionData(sec.id, 'airlineLogos', l); }} className="font-bold cursor-pointer text-slate-900 text-xs">+ Add URL</button>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-2">
                                      {(Array.isArray(sec.data?.airlineLogos) ? sec.data.airlineLogos : []).map((logoItem: any, lIdx: number, allLogos: any[]) => (
                                        <div key={lIdx} draggable onDragStart={(e) => e.dataTransfer.setData('air-logo', lIdx.toString())} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const from = parseInt(e.dataTransfer.getData('air-logo'), 10); if (isNaN(from) || from === lIdx) return; const upd = [...allLogos]; const [r] = upd.splice(from, 1); upd.splice(lIdx, 0, r); updateSectionData(sec.id, 'airlineLogos', upd); }} className="relative flex flex-col gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2 cursor-grab">
                                          {logoItem.src ? <img src={logoItem.src} alt={logoItem.alt} className="w-full h-12 object-contain bg-white rounded border border-slate-100" /> : <div className="w-full h-12 bg-slate-100 rounded border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-gray-500">No image</div>}
                                          <input type="text" value={logoItem.src || ''} onChange={(e) => { const u = [...allLogos]; u[lIdx] = { ...u[lIdx], src: e.target.value }; updateSectionData(sec.id, 'airlineLogos', u); }} className="w-full text-[10px] px-1.5 py-1 rounded border border-slate-200 bg-white" placeholder="Image URL" />
                                          <input type="text" value={logoItem.alt || ''} onChange={(e) => { const u = [...allLogos]; u[lIdx] = { ...u[lIdx], alt: e.target.value }; updateSectionData(sec.id, 'airlineLogos', u); }} className="w-full text-[10px] px-1.5 py-1 rounded border border-slate-200 bg-white" placeholder="Alt text" />
                                          <button type="button" onClick={() => { const u = allLogos.filter((_, i) => i !== lIdx); updateSectionData(sec.id, 'airlineLogos', u); }} className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-red text-white text-[10px] flex items-center justify-center font-bold">×</button>
                                        </div>
                                      ))}
                                    </div>
                                  </div>

                                </div>

                                {/* ── HOTEL PANEL ── */}
                                <div className="flex flex-col gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">

                                  <span className="text-[11px] font-extrabold text-emerald-700 uppercase tracking-widest">🏨 Hotels Section</span>

                                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">EYEBROW TEXT</label>
                                      <input type="text" value={sec.data?.hotelEyebrow || ''} onChange={(e) => updateSectionData(sec.id, 'hotelEyebrow', e.target.value)} placeholder="HOTEL PARTNERS" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">SECTION TITLE</label>
                                      <input type="text" value={sec.data?.hotelTitle || ''} onChange={(e) => updateSectionData(sec.id, 'hotelTitle', e.target.value)} placeholder="Our Recommended Hotels" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">VIEW ALL BUTTON LABEL</label>
                                      <input type="text" value={sec.data?.hotelViewAllLabel || ''} onChange={(e) => updateSectionData(sec.id, 'hotelViewAllLabel', e.target.value)} placeholder="View All Hotels" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">VIEW ALL PAGE SLUG</label>
                                      <input type="text" value={sec.data?.hotelViewAllSlug || ''} onChange={(e) => updateSectionData(sec.id, 'hotelViewAllSlug', e.target.value)} placeholder="/hotels" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">CAROUSEL SPEED (MS)</label>
                                      <input type="number" step="1000" placeholder="30000" value={sec.data?.hotelSpeedMs !== undefined ? sec.data.hotelSpeedMs : 30000} onChange={(e) => updateSectionData(sec.id, 'hotelSpeedMs', Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">SCROLL DIRECTION</label>
                                      <select value={sec.data?.hotelDirection || 'left'} onChange={(e) => updateSectionData(sec.id, 'hotelDirection', e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900 bg-white">
                                        <option value="left">⬅️ Left</option>
                                        <option value="right">➡️ Right</option>
                                      </select>
                                    </div>
                                  </div>

                                  {/* Hotel Logos */}
                                  <div className="flex flex-col mt-1">
                                    <div className="flex justify-between items-center mb-3">
                                      <span className="text-[10px] font-bold text-slate-600">🖼️ Hotel Logos (Drag to reorder)</span>
                                      <div className="flex gap-2">
                                        <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary hover:bg-white hover:text-primary text-white text-[10px] font-bold cursor-pointer transition-colors">
                                          <Upload className="w-3.5 h-3.5" /> Upload Logos
                                          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => {
                                            const files = Array.from(e.target.files || []) as File[];
                                            if (files.length === 0) return;
                                            const currentLogos = Array.isArray(sec.data?.hotelLogos) ? [...sec.data.hotelLogos] : [];
                                            (async () => {
                                              for (const file of files) {
                                                const url = await uploadFileToFtp(file, 'logos');
                                                if (url) { currentLogos.push({ src: url, alt: file.name.replace(/\.[^/.]+$/, '') }); updateSectionData(sec.id, 'hotelLogos', [...currentLogos]); }
                                              }
                                            })();
                                          }} />
                                        </label>
                                        <button type="button" onClick={() => { const l = Array.isArray(sec.data?.hotelLogos) ? [...sec.data.hotelLogos] : []; l.push({ src: '', alt: 'New Hotel' }); updateSectionData(sec.id, 'hotelLogos', l); }} className="font-bold cursor-pointer text-slate-900 text-xs">+ Add URL</button>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-2">
                                      {(Array.isArray(sec.data?.hotelLogos) ? sec.data.hotelLogos : []).map((logoItem: any, lIdx: number, allLogos: any[]) => (
                                        <div key={lIdx} draggable onDragStart={(e) => e.dataTransfer.setData('hotel-logo', lIdx.toString())} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const from = parseInt(e.dataTransfer.getData('hotel-logo'), 10); if (isNaN(from) || from === lIdx) return; const upd = [...allLogos]; const [r] = upd.splice(from, 1); upd.splice(lIdx, 0, r); updateSectionData(sec.id, 'hotelLogos', upd); }} className="relative flex flex-col gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2 cursor-grab">
                                          {logoItem.src ? <img src={logoItem.src} alt={logoItem.alt} className="w-full h-12 object-contain bg-white rounded border border-slate-100" /> : <div className="w-full h-12 bg-slate-100 rounded border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-gray-500">No image</div>}
                                          <input type="text" value={logoItem.src || ''} onChange={(e) => { const u = [...allLogos]; u[lIdx] = { ...u[lIdx], src: e.target.value }; updateSectionData(sec.id, 'hotelLogos', u); }} className="w-full text-[10px] px-1.5 py-1 rounded border border-slate-200 bg-white" placeholder="Image URL" />
                                          <input type="text" value={logoItem.alt || ''} onChange={(e) => { const u = [...allLogos]; u[lIdx] = { ...u[lIdx], alt: e.target.value }; updateSectionData(sec.id, 'hotelLogos', u); }} className="w-full text-[10px] px-1.5 py-1 rounded border border-slate-200 bg-white" placeholder="Alt text" />
                                          <button type="button" onClick={() => { const u = allLogos.filter((_, i) => i !== lIdx); updateSectionData(sec.id, 'hotelLogos', u); }} className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-red text-white text-[10px] flex items-center justify-center font-bold">×</button>
                                        </div>
                                      ))}
                                    </div>
                                  </div>

                                </div>

                              </div>

                            )}



                            {(sec.type === 'Certifications Flip Cards' || sec.type === 'Our Certifications') && (

                              <div className="flex flex-col gap-5 p-6 bg-white border border-slate-200 rounded-xl">

                                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">

                                  <span className="text-sm font-extrabold text-primary uppercase tracking-wide">

                                    🏅 Certifications 3D Flip Cards Manager

                                  </span>

                                </div>

                                <div className="grid grid-cols-1 gap-2">

                                  <div>

                                    <label className="block text-[10px] font-bold text-ink-lt mb-1">EYEBROW TEXT</label>

                                    <input

                                      type="text"

                                      value={sec.data?.eyebrow || 'WHY THEY MATTER'}

                                      onChange={(e) => updateSectionData(sec.id, 'eyebrow', e.target.value)}

                                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[10px] font-bold text-ink-lt mb-1">SECTION TITLE</label>

                                    <input

                                      type="text"

                                      value={sec.data?.title || 'OUR CERTIFICATIONS'}

                                      onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}

                                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"

                                    />

                                  </div>

                                </div>



                                {/* Background Image Upload & Preview Row */}

                                <div className="flex flex-col gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">

                                  <label className="block text-[10px] font-bold text-gray-500">

                                    SECTION BACKGROUND IMAGE

                                  </label>

                                  <div className="grid grid-cols-[150px_1fr] gap-6 items-center">

                                    {/* Image Live Preview */}

                                    <div className="flex items-center justify-center relative w-[150px] h-[100px] rounded-lg overflow-hidden border border-slate-300 bg-white">

                                      {sec.data?.bgImage ? (

                                        <img src={sec.data.bgImage} alt="Background preview" className="w-full h-full object-cover" />

                                      ) : (

                                        <span className="text-xs text-soft-ink">No Image</span>

                                      )}

                                    </div>



                                    {/* Upload Button + File Input */}

                                    <div className="flex flex-col gap-3">

                                      <div className="w-full">

                                        <ImageUploadWidget

                                          value={sec.data?.bgImage || ''}

                                          onChange={(url) => updateSectionData(sec.id, 'bgImage', url)}

                                          subfolder="banners"

                                        />

                                      </div>

                                      <span className="text-xs text-gray-500">Upload background image (JPG, PNG, WebP) for the section. Suggested size: 1920x800px.</span>

                                    </div>

                                  </div>

                                </div>



                                {/* Certification Flip Cards Editor List with Drag-and-Drop & Preview */}

                                <div className="flex flex-col gap-4">

                                  <div className="flex justify-between items-center border-b border-slate-100 pb-2">

                                    <span className="text-sm font-extrabold text-slate-800">

                                      Flip Cards Items ({((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : []).length})

                                    </span>

                                    <button

                                      type="button"

                                      onClick={() => {

                                        const currentItems = (sec.data?.items && Array.isArray(sec.data.items)) ? [...sec.data.items] : [];

                                        currentItems.push({

                                          logo: '',

                                          title: 'New Accreditation',

                                          description: 'Add detailed certification description here.',

                                          linkUrl: ''

                                        });

                                        updateSectionData(sec.id, 'items', currentItems);

                                      }}

                                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer text-white bg-primary hover:bg-white hover:text-primary transition-colors shadow-sm"

                                    >

                                      + Add Certification Card

                                    </button>

                                  </div>



                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

                                    {((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                      { logo: '/img/tico-logo.png', title: 'TICO - Travel Industry Council of Ontario', description: 'TICO regulates travel agencies in Ontario, protecting consumer prepaid funds and ensuring compliance with strict British travel industry regulations.' },

                                      { logo: '/img/iata-logo.png', title: 'IATA - International Air Transport Association', description: 'Being an IATA accredited agency allows us to work directly with airlines, offering competitive airfares, seamless ticketing, and exclusive deals.' },

                                      { logo: '/img/acta-logo.png', title: 'ACTA - Association of British Travel Agencies', description: 'ACTA membership advocates for ethical travel practices and professional excellence across the British travel industry.' },

                                      { logo: '/img/asta-logo.png', title: 'ASTA - American Society of Travel Advisors', description: 'ASTA certification connects us with global travel standards and verified international destination management networks.' },

                                      { logo: '/img/atac-logo.png', title: 'ATAC - Air Transportation Association of UK', description: 'ATAC represents air transport excellence and safe aviation ticketing protocols across UK.' },

                                      { logo: '/img/mofa-logo.png', title: 'Saudi Ministry of Foreign Affairs', description: 'Official Saudi Ministry authorization for processing Umrah, Hajj, business, and tourist visas directly from UK.' }

                                    ]).map((item: any, cIdx: number, allCards: any[]) => (

                                      <div

                                        key={cIdx}

                                        draggable

                                        onDragStart={(e) => {

                                          e.dataTransfer.setData('text/plain', String(cIdx));

                                          e.dataTransfer.effectAllowed = 'move';

                                        }}

                                        onDragOver={(e) => {

                                          e.preventDefault();

                                        }}

                                        onDrop={(e) => {

                                          e.preventDefault();

                                          const fromIndex = Number(e.dataTransfer.getData('text/plain'));

                                          if (isNaN(fromIndex) || fromIndex === cIdx) return;

                                          const updated = [...allCards];

                                          const [movedCard] = updated.splice(fromIndex, 1);

                                          updated.splice(cIdx, 0, movedCard);

                                          updateSectionData(sec.id, 'items', updated);

                                        }}

                                        className="flex flex-col gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg hover:border-emerald-300 transition-colors shadow-sm cursor-grab active:cursor-grabbing"

                                      >

                                        {/* Card Top Drag Handle & Delete Button */}

                                        <div className="flex justify-between items-center pb-2 border-b border-slate-200">

                                          <span className="text-xs font-bold text-slate-700 flex items-center gap-1" title="Drag to reorder card">

                                            <span className="text-gray-500">⋮⋮</span> Card #{cIdx + 1}

                                          </span>

                                          <button

                                            type="button"

                                            onClick={() => {

                                              const updated = allCards.filter((_, i) => i !== cIdx);

                                              updateSectionData(sec.id, 'items', updated);

                                            }}

                                            className="flex items-center justify-center w-6 h-6 rounded-md bg-red-50 text-red-500 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"

                                            title="Remove card"

                                          >

                                            <Trash2 className="w-3 h-3" />

                                          </button>

                                        </div>



                                        {/* Logo Upload & Preview */}

                                        <div className="mb-1">

                                          <label className="block text-[10px] font-bold text-ink-lt mb-1">FRONT LOGO</label>

                                          <ImageUploadWidget

                                            value={item.logo || ''}

                                            onChange={(url) => {

                                              const current = [...allCards];

                                              current[cIdx] = { ...current[cIdx], logo: url };

                                              updateSectionData(sec.id, 'items', current);

                                            }}

                                            subfolder="uploads"

                                            compact={true}

                                          />

                                        </div>



                                        <div>

                                          <label className="block text-[10px] font-bold text-ink-lt mb-1">BACKSIDE TITLE</label>

                                          <input

                                            type="text"

                                            value={item.title || ''}

                                            onChange={(e) => {

                                              const current = [...allCards];

                                              current[cIdx] = { ...current[cIdx], title: e.target.value };

                                              updateSectionData(sec.id, 'items', current);

                                            }}

                                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"

                                          />

                                        </div>



                                        <div>

                                          <label className="block text-[10px] font-bold text-ink-lt mb-1">BACKSIDE DESCRIPTION</label>

                                          <textarea

                                            rows={3}

                                            value={item.description || ''}

                                            onChange={(e) => {

                                              const current = [...allCards];

                                              current[cIdx] = { ...current[cIdx], description: e.target.value };

                                              updateSectionData(sec.id, 'items', current);

                                            }}

                                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors resize-y"

                                          />

                                        </div>

                                      </div>

                                    ))}

                                  </div>

                                </div>

                              </div>

                            )}



                            {(sec.type === 'Flight Assistance CTA' || sec.type === 'Flight Desk CTA') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <span className="text-[11px] font-extrabold text-primary uppercase">

                                  📞 Flight Booking Assistance CTA Banner Manager

                                </span>

                                <div className="grid grid-cols-2 gap-8">

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">BUTTON LABEL</label>

                                    <input

                                      type="text"

                                      value={sec.data?.btnLabel || 'Contact Flight Desk'}

                                      onChange={(e) => updateSectionData(sec.id, 'btnLabel', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">BUTTON LINK</label>

                                    <input

                                      type="text"

                                      value={sec.data?.btnLink || '/contact'}

                                      onChange={(e) => updateSectionData(sec.id, 'btnLink', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                    />

                                  </div>

                                </div>

                              </div>

                            )}



                            {(sec.type === 'Contact Info Cards' || sec.type === 'Contact Bar') && (

                              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex flex-col gap-5">

                                <div className="flex items-center justify-between pb-3 border-b border-slate-200">

                                  <div className="flex items-center gap-2.5">

                                    <div className="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center shadow-sm">

                                      <i className="fa-solid fa-map-location-dot text-sm"></i>

                                    </div>

                                    <div>

                                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">

                                        Contact Info Cards & Locations Manager

                                      </h4>

                                      <p className="text-[10px] text-gray-500 font-medium">

                                        Configure addresses, phone lines, emails, and direct social URLs for contact cards

                                      </p>

                                    </div>

                                  </div>

                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">

                                    3 Live Cards

                                  </span>

                                </div>



                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

                                  {/* Card 1: Locations Box */}

                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-3.5 hover:border-primary/30 transition-all">

                                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">

                                      <div className="w-6 h-6 rounded-lg bg-emerald-50 text-primary flex items-center justify-center text-xs">

                                        <i className="fa-solid fa-location-dot"></i>

                                      </div>

                                      <span className="text-xs font-bold text-slate-800">Card 1: Locations Info</span>

                                    </div>



                                    <div className="flex flex-col gap-3">

                                      <div>

                                        <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">

                                          Card Title

                                        </label>

                                        <input

                                          type="text"

                                          value={sec.data?.card1Title || 'OUR LOCATIONS'}

                                          onChange={(e) => updateSectionData(sec.id, 'card1Title', e.target.value)}

                                          placeholder="e.g. OUR LOCATIONS"

                                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                        />

                                      </div>



                                      <div>

                                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">

                                          Head Office Address

                                        </label>

                                        <textarea

                                          rows={2}

                                          value={sec.data?.headAddress || '1325 Eglinton Ave E Suite Number 218, Mississauga, ON L4W 4L9, UK'}

                                          onChange={(e) => updateSectionData(sec.id, 'headAddress', e.target.value)}

                                          placeholder="Enter head office full address..."

                                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none"

                                        />

                                      </div>



                                      <div>

                                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">

                                          Branch Office Address

                                        </label>

                                        <textarea

                                          rows={2}

                                          value={sec.data?.branchAddress || '22 Ontario St S, Milton, ON L9T 2M6, UK'}

                                          onChange={(e) => updateSectionData(sec.id, 'branchAddress', e.target.value)}

                                          placeholder="Enter branch office full address..."

                                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none"

                                        />

                                      </div>

                                    </div>

                                  </div>



                                  {/* Card 2: Support Box */}

                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-3.5 hover:border-primary/30 transition-all">

                                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">

                                      <div className="w-6 h-6 rounded-lg bg-emerald-50 text-primary flex items-center justify-center text-xs">

                                        <i className="fa-solid fa-phone"></i>

                                      </div>

                                      <span className="text-xs font-bold text-slate-800">Card 2: 24/7 Phone Support</span>

                                    </div>



                                    <div className="flex flex-col gap-3">

                                      <div>

                                        <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">

                                          Card Title

                                        </label>

                                        <input

                                          type="text"

                                          value={sec.data?.card2Title || '24/7 SUPPORT'}

                                          onChange={(e) => updateSectionData(sec.id, 'card2Title', e.target.value)}

                                          placeholder="e.g. 24/7 SUPPORT"

                                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                        />

                                      </div>



                                      {/* Dynamic Support Rows Manager with Tab Switches */}

                                      <div className="flex flex-col gap-2.5">

                                        {(() => {

                                          const supportList: any[] = (sec.data?.supportItems && Array.isArray(sec.data.supportItems) && sec.data.supportItems.length > 0)

                                            ? sec.data.supportItems

                                            : [

                                              { phone: sec.data?.phone1 || '+44 795 7197 390', label: '', text: sec.data?.phone1 || '+44 795 7197 390', url: `tel:${(sec.data?.phone1 || '+44 795 7197 390').replace(/\s+/g, '')}`, openInNewTab: false },

                                              { phone: sec.data?.phone2 || '+44 177 2252 996', label: 'Reservation', text: `${sec.data?.phone2 || '+44 177 2252 996'} - Reservation`, url: `tel:${(sec.data?.phone2 || '+44 177 2252 996').replace(/\s+/g, '')}`, openInNewTab: false },

                                              { phone: sec.data?.phone3 || '+44 177 2252 996', label: 'Saudi Visa', text: `${sec.data?.phone3 || '+44 177 2252 996'} - Saudi Visa`, url: `tel:${(sec.data?.phone3 || '+44 177 2252 996').replace(/\s+/g, '')}`, openInNewTab: false },

                                            ];



                                          return supportList.map((item: any, cIdx: number) => {

                                            const isFirst = cIdx === 0;

                                            const isLast = cIdx === supportList.length - 1;



                                            return (

                                              <div key={cIdx} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex flex-col gap-2">

                                                <div className="flex items-center justify-between gap-2">

                                                  <div className="flex items-center gap-1 shrink-0">

                                                    <button

                                                      type="button"

                                                      disabled={isFirst}

                                                      onClick={() => {

                                                        if (isFirst) return;

                                                        const updated = [...supportList];

                                                        const temp = updated[cIdx - 1];

                                                        updated[cIdx - 1] = updated[cIdx];

                                                        updated[cIdx] = temp;

                                                        updateSectionData(sec.id, 'supportItems', updated);

                                                      }}

                                                      className={`p-1 rounded-md border border-slate-200 flex items-center justify-center transition-colors ${isFirst ? 'opacity-30 cursor-not-allowed bg-slate-100 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer shadow-2xs'

                                                        }`}

                                                      title="Move Up"

                                                    >

                                                      <MoveUp className="w-3 h-3" />

                                                    </button>

                                                    <button

                                                      type="button"

                                                      disabled={isLast}

                                                      onClick={() => {

                                                        if (isLast) return;

                                                        const updated = [...supportList];

                                                        const temp = updated[cIdx + 1];

                                                        updated[cIdx + 1] = updated[cIdx];

                                                        updated[cIdx] = temp;

                                                        updateSectionData(sec.id, 'supportItems', updated);

                                                      }}

                                                      className={`p-1 rounded-md border border-slate-200 flex items-center justify-center transition-colors ${isLast ? 'opacity-30 cursor-not-allowed bg-slate-100 text-gray-500' : 'bg-white hover:bg-slate-100 text-slate-700 cursor-pointer shadow-2xs'

                                                        }`}

                                                      title="Move Down"

                                                    >

                                                      <MoveDown className="w-3 h-3" />

                                                    </button>

                                                  </div>



                                                  <div className="flex items-center gap-3">

                                                    <div className="flex items-center gap-1.5">

                                                      <span className="text-[9px] font-bold text-slate-600">New Tab</span>

                                                      <Switch

                                                        checked={item.openInNewTab ?? false}

                                                        onChange={(val) => {

                                                          const updated = [...supportList];

                                                          updated[cIdx] = { ...updated[cIdx], openInNewTab: val };

                                                          updateSectionData(sec.id, 'supportItems', updated);

                                                        }}

                                                      />

                                                    </div>

                                                    <button

                                                      type="button"

                                                      onClick={() => {

                                                        const updated = supportList.filter((_: any, i: number) => i !== cIdx);

                                                        updateSectionData(sec.id, 'supportItems', updated);

                                                      }}

                                                      className="text-white hover:bg-red-700 bg-red border-none rounded-md p-1 cursor-pointer flex items-center justify-center transition-colors"

                                                      title="Remove row"

                                                    >

                                                      <Trash2 className="w-3 h-3" />

                                                    </button>

                                                  </div>

                                                </div>



                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5 w-full">

                                                  <input

                                                    type="text"

                                                    placeholder="Phone / Text (e.g. +44 177 2252 996"

                                                    value={item.phone || item.text || ''}

                                                    onChange={(e) => {

                                                      const updated = [...supportList];

                                                      const phoneVal = e.target.value;

                                                      const labelVal = item.label || '';

                                                      const combined = labelVal ? `${phoneVal} - ${labelVal}` : phoneVal;



                                                      let autoUrl = item.url;

                                                      if (!autoUrl || autoUrl.startsWith('tel:') || autoUrl.startsWith('mailto:')) {

                                                        if (phoneVal.includes('@')) {

                                                          autoUrl = `mailto:${phoneVal.trim()}`;

                                                        } else if (phoneVal.replace(/[^0-9+]/g, '').length > 5) {

                                                          autoUrl = `tel:${phoneVal.replace(/[^0-9+]/g, '')}`;

                                                        }

                                                      }



                                                      updated[cIdx] = {

                                                        ...updated[cIdx],

                                                        phone: phoneVal,

                                                        label: labelVal,

                                                        text: combined,

                                                        url: autoUrl || updated[cIdx].url || ''

                                                      };

                                                      updateSectionData(sec.id, 'supportItems', updated);

                                                    }}

                                                    className="p-1.5 rounded border border-slate-300 text-xs font-medium bg-white"

                                                  />

                                                  <input

                                                    type="text"

                                                    placeholder="Label (e.g. Reservation)"

                                                    value={item.label || ''}

                                                    onChange={(e) => {

                                                      const updated = [...supportList];

                                                      const labelVal = e.target.value;

                                                      const phoneVal = item.phone || item.text || '';

                                                      const combined = labelVal ? `${phoneVal} - ${labelVal}` : phoneVal;

                                                      updated[cIdx] = {

                                                        ...updated[cIdx],

                                                        label: labelVal,

                                                        phone: phoneVal,

                                                        text: combined

                                                      };

                                                      updateSectionData(sec.id, 'supportItems', updated);

                                                    }}

                                                    className="p-1.5 rounded border border-slate-300 text-xs font-medium bg-white"

                                                  />

                                                  <input

                                                    type="text"

                                                    placeholder="Action Link (e.g. tel:+441772252996"

                                                    value={item.url || ''}

                                                    onChange={(e) => {

                                                      const updated = [...supportList];

                                                      updated[cIdx] = { ...updated[cIdx], url: e.target.value };

                                                      updateSectionData(sec.id, 'supportItems', updated);

                                                    }}

                                                    className="p-1.5 rounded border border-slate-300 text-xs font-mono bg-white"

                                                  />

                                                </div>

                                              </div>

                                            );

                                          });

                                        })()}

                                      </div>

                                    </div>

                                  </div>



                                  {/* Card 3: Email Box */}

                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-3.5 hover:border-primary/30 transition-all">

                                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">

                                      <div className="w-6 h-6 rounded-lg bg-emerald-50 text-primary flex items-center justify-center text-xs">

                                        <i className="fa-solid fa-envelope"></i>

                                      </div>

                                      <span className="text-xs font-bold text-slate-800">Card 3: Email & Socials</span>

                                    </div>



                                    <div className="flex flex-col gap-3">

                                      <div>

                                        <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">

                                          Card Title

                                        </label>

                                        <input

                                          type="text"

                                          value={sec.data?.card3Title || 'EMAIL US'}

                                          onChange={(e) => updateSectionData(sec.id, 'card3Title', e.target.value)}

                                          placeholder="e.g. EMAIL US"

                                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                        />

                                      </div>



                                      <div>

                                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">

                                          Official Email Address

                                        </label>

                                        <input

                                          type="email"

                                          value={sec.data?.email || 'saudivisa@britishhajjtravel.com'}

                                          onChange={(e) => updateSectionData(sec.id, 'email', e.target.value)}

                                          placeholder="info@britishhajjtravel.com"

                                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-800 font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                        />

                                      </div>

                                    </div>

                                  </div>

                                </div>



                                {/* Dynamic Social Media Links Manager */}

                                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-3">

                                  <div className="flex justify-between items-center pb-2 border-b border-slate-100">

                                    <div className="flex items-center gap-2">

                                      <span className="text-xs font-bold text-slate-800 uppercase">

                                        📱 Social Media Profiles (With Icons)

                                      </span>

                                    </div>

                                    <button

                                      type="button"

                                      onClick={() => {

                                        const currentSocials = sec.data?.socialLinks && Array.isArray(sec.data.socialLinks)

                                          ? [...sec.data.socialLinks]

                                          : [

                                            { name: 'Facebook', url: sec.data?.facebookUrl || 'https://www.facebook.com/britishhajjtravel', icon: '/img/fb.svg', openInNewTab: true },

                                            { name: 'Instagram', url: sec.data?.instagramUrl || 'https://www.instagram.com/britishhajjtravel/', icon: '/img/insta.svg', openInNewTab: true },

                                            { name: 'LinkedIn', url: sec.data?.linkedinUrl || 'https://ca.linkedin.com/company/britishhajjtravel', icon: '/img/in.svg', openInNewTab: true },

                                            { name: 'TikTok', url: sec.data?.tiktokUrl || 'https://www.tiktok.com/@britishhajjtravel', icon: '/img/tik.svg', openInNewTab: true },

                                          ];

                                        currentSocials.push({ name: 'New Network', url: 'https://', icon: '', openInNewTab: true });

                                        updateSectionData(sec.id, 'socialLinks', currentSocials);

                                      }}

                                      className="bg-primary hover:bg-white hover:text-primary text-white px-3 py-1.5 rounded-lg text-xs font-bold border-none cursor-pointer flex items-center gap-1.5 transition-colors"

                                    >

                                      <i className="fa-solid fa-plus text-[10px]"></i> Add Social Icon

                                    </button>

                                  </div>



                                  {(() => {

                                    const socialList: any[] = (sec.data?.socialLinks && Array.isArray(sec.data.socialLinks) && sec.data.socialLinks.length > 0)

                                      ? sec.data.socialLinks

                                      : [

                                        { name: 'Facebook', url: sec.data?.facebookUrl || 'https://www.facebook.com/britishhajjtravel', icon: sec.data?.facebookIcon || '/img/fb.svg', openInNewTab: true },

                                        { name: 'Instagram', url: sec.data?.instagramUrl || 'https://www.instagram.com/britishhajjtravel/', icon: sec.data?.instagramIcon || '/img/insta.svg', openInNewTab: true },

                                        { name: 'LinkedIn', url: sec.data?.linkedinUrl || 'https://ca.linkedin.com/company/britishhajjtravel', icon: sec.data?.linkedinIcon || '/img/in.svg', openInNewTab: true },

                                        { name: 'TikTok', url: sec.data?.tiktokUrl || 'https://www.tiktok.com/@britishhajjtravel', icon: sec.data?.tiktokIcon || '/img/tik.svg', openInNewTab: true },

                                        { name: 'Twitter X', url: sec.data?.twitterUrl || 'https://twitter.com/britishhajjtravel', icon: sec.data?.twitterIcon || '/img/x.svg', openInNewTab: true },

                                        { name: 'Pinterest', url: sec.data?.pinterestUrl || 'https://pinterest.com/britishhajjtravel', icon: sec.data?.pinterestIcon || '/img/pinterest.svg', openInNewTab: true },

                                      ];



                                    return (

                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

                                        {socialList.map((item: any, sIdx: number) => (

                                          <div key={sIdx} className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-col gap-2.5">

                                            <div className="flex justify-between items-center">

                                              <span className="text-[10px] font-bold text-gray-500 uppercase">

                                                Icon #{sIdx + 1}: {item.name || 'Social Link'}

                                              </span>

                                              <button

                                                type="button"

                                                onClick={() => {

                                                  const updated = socialList.filter((_: any, i: number) => i !== sIdx);

                                                  updateSectionData(sec.id, 'socialLinks', updated);

                                                }}

                                                className="text-white hover:bg-red-700 bg-red border-none rounded-lg p-1.5 cursor-pointer flex items-center justify-center transition-colors"

                                                title="Remove icon"

                                              >

                                                <Trash2 className="w-3 h-3" />

                                              </button>

                                            </div>



                                            <div className="flex gap-3 items-center">

                                              <div className="w-10 h-10 bg-primary rounded-lg p-1.5 flex items-center justify-center shrink-0 border border-slate-200 shadow-sm">

                                                {item.icon ? (

                                                  <img src={item.icon} alt={item.name} className="w-6 h-6 max-h-full max-w-full object-contain" />

                                                ) : (

                                                  <span className="text-[9px] text-white font-bold">Icon</span>

                                                )}

                                              </div>



                                              <div className="flex-1 flex flex-col gap-1.5">

                                                <div className="grid grid-cols-2 gap-2">

                                                  <input

                                                    type="text"

                                                    placeholder="Name (e.g. Facebook)"

                                                    value={item.name || ''}

                                                    onChange={(e) => {

                                                      const updated = [...socialList];

                                                      updated[sIdx] = { ...updated[sIdx], name: e.target.value };

                                                      updateSectionData(sec.id, 'socialLinks', updated);

                                                    }}

                                                    className="p-1.5 rounded border border-slate-300 text-xs bg-white"

                                                  />

                                                  <input

                                                    type="text"

                                                    placeholder="Target URL (https://...)"

                                                    value={item.url || ''}

                                                    onChange={(e) => {

                                                      const updated = [...socialList];

                                                      updated[sIdx] = { ...updated[sIdx], url: e.target.value };

                                                      updateSectionData(sec.id, 'socialLinks', updated);

                                                    }}

                                                    className="p-1.5 rounded border border-slate-300 text-xs font-mono bg-white"

                                                  />

                                                </div>



                                                <div className="flex gap-2 items-center justify-between">

                                                  <label className="flex bg-slate-200 hover:bg-slate-300 text-slate-800 px-2 py-1 rounded text-[10px] font-bold cursor-pointer gap-1.5 items-center transition-colors">

                                                    <Upload className="w-3 h-3" /> Upload

                                                    <input

                                                      type="file"

                                                      accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif,image/avif,.svg"

                                                      className="hidden"

                                                      onChange={async (e) => {

                                                        const file = e.target.files?.[0];

                                                        if (file) {

                                                          const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();

                                                          if (!['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'].includes(extension)) {

                                                            alert('Please upload an SVG, PNG, JPG, WebP, GIF or AVIF image.');

                                                            e.currentTarget.value = '';

                                                            return;

                                                          }

                                                          const url = await uploadFileToFtp(file, 'social');

                                                          if (url) {

                                                            const updated = [...socialList];

                                                            updated[sIdx] = { ...updated[sIdx], icon: url };

                                                            updateSectionData(sec.id, 'socialLinks', updated);

                                                          }

                                                        }

                                                      }}

                                                    />

                                                  </label>



                                                  <div className="flex items-center gap-2">

                                                    <span className="text-[10px] font-bold text-slate-600">Open in New Tab</span>

                                                    <Switch

                                                      checked={item.openInNewTab ?? true}

                                                      onChange={(val) => {

                                                        const updated = [...socialList];

                                                        updated[sIdx] = { ...updated[sIdx], openInNewTab: val };

                                                        updateSectionData(sec.id, 'socialLinks', updated);

                                                      }}

                                                    />

                                                  </div>

                                                </div>

                                              </div>

                                            </div>

                                          </div>

                                        ))}

                                      </div>

                                    );

                                  })()}

                                </div>

                              </div>

                            )}







                            {["Quote Form", "Package Inquiry Form", "Package Detail Form", "Visa Consultation Form", "Flight Booking Form", "Contact Us Form", "Drop Us A Message Form"].includes(sec.type) && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <span className="text-[11px] font-extrabold text-primary uppercase">

                                  📝 Dynamic Form Settings

                                </span>

                                <div className="grid grid-cols-2 gap-4">

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">BACKGROUND COLOR</label>

                                    <input

                                      type="text"

                                      placeholder="e.g. #F0FAF0 or transparent"

                                      value={sec.data?.bgColor || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'bgColor', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                    />

                                  </div>

                                  <div>

                                    <label className="block text-[9px] font-bold text-gray-500 mb-0.5">MAX WIDTH (e.g. 1280px)</label>

                                    <input

                                      type="text"

                                      placeholder="e.g. 1280px"

                                      value={sec.data?.maxWidth || ''}

                                      onChange={(e) => updateSectionData(sec.id, 'maxWidth', e.target.value)}

                                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                    />

                                  </div>

                                </div>

                              </div>

                            )}



                            {(sec.type === 'Contact Maps' || sec.type === 'Google Maps') && (

                              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3 mt-1">

                                <span className="text-[11px] font-extrabold text-primary uppercase">

                                  🗺️ Dual Office Google Maps Manager

                                </span>

                                <div className="grid grid-cols-2 gap-8 p-4 bg-slate-50 border border-slate-200 rounded-lg mb-4">

                                  {/* Head Office Map Controls */}

                                  <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 flex flex-col gap-2">

                                    <span className="text-xs font-bold text-slate-800">📍 Head Office Location</span>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">LOCATION TITLE</label>

                                      <input

                                        type="text"

                                        value={sec.data?.headTitle || 'Head Office'}

                                        onChange={(e) => updateSectionData(sec.id, 'headTitle', e.target.value)}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">LOCATION ADDRESS</label>

                                      <input

                                        type="text"

                                        value={sec.data?.headAddress || '1325 Eglinton Ave E Suite Number 218, Mississauga, ON L4W 4L9, UK'}

                                        onChange={(e) => updateSectionData(sec.id, 'headAddress', e.target.value)}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">HEAD MAP EMBED URL</label>

                                      <input

                                        type="text"

                                        value={sec.data?.headMapUrl || ''}

                                        placeholder="https://www.google.com/maps/embed?..."

                                        onChange={(e) => updateSectionData(sec.id, 'headMapUrl', e.target.value)}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                  </div>



                                  {/* Branch Office Map Controls */}

                                  <div className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 flex flex-col gap-2">

                                    <span className="text-xs font-bold text-slate-800">📍 Branch Office Location</span>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">LOCATION TITLE</label>

                                      <input

                                        type="text"

                                        value={sec.data?.branchTitle || 'Branch Office'}

                                        onChange={(e) => updateSectionData(sec.id, 'branchTitle', e.target.value)}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">LOCATION ADDRESS</label>

                                      <input

                                        type="text"

                                        value={sec.data?.branchAddress || '22 Ontario St S, Milton, ON L9T 2M6, UK'}

                                        onChange={(e) => updateSectionData(sec.id, 'branchAddress', e.target.value)}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                    <div>

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">BRANCH MAP EMBED URL</label>

                                      <input

                                        type="text"

                                        value={sec.data?.branchMapUrl || ''}

                                        placeholder="https://www.google.com/maps/embed?..."

                                        onChange={(e) => updateSectionData(sec.id, 'branchMapUrl', e.target.value)}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                  </div>

                                </div>

                              </div>

                            )}











                            {(sec.type === 'Contact') && (

                              <div className="flex flex-col gap-4">

                                <div className="flex items-center justify-between pb-3 border-b border-slate-200">

                                  <div className="flex items-center gap-2.5">

                                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-primary flex items-center justify-center text-sm font-bold shadow-xs">

                                      <i className="fa-solid fa-address-book"></i>

                                    </div>

                                    <div>

                                      <h3 className="text-sm font-bold text-white m-0">Contact &amp; Support Info Manager</h3>

                                      <p className="text-[11px] text-white m-0">Configure contact details, landlines, WhatsApp desks &amp; office addresses displayed beside the homepage form.</p>

                                    </div>

                                  </div>

                                  <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-primary px-2.5 py-1 rounded-full border border-emerald-200">

                                    Homepage Contact

                                  </span>

                                </div>



                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

                                  {/* Group 1: Section Headings & Email */}

                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col gap-3">

                                    <div className="flex items-center gap-2 pb-2 border-b border-slate-100">

                                      <div className="w-6 h-6 rounded-lg bg-emerald-50 text-primary flex items-center justify-center text-xs">

                                        <i className="fa-solid fa-heading"></i>

                                      </div>

                                      <span className="text-xs font-bold text-slate-800">1. Section Headings &amp; Email</span>

                                    </div>



                                    <div>

                                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">

                                        Eyebrow Tag

                                      </label>

                                      <input

                                        type="text"

                                        value={sec.data?.eyebrow !== undefined ? sec.data.eyebrow : 'GET IN TOUCH'}

                                        onChange={(e) => updateSectionData(sec.id, 'eyebrow', e.target.value)}

                                        placeholder="e.g. GET IN TOUCH"

                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                      />

                                    </div>



                                    <div>

                                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">

                                        Main Section Title

                                      </label>

                                      <input

                                        type="text"

                                        value={sec.data?.title !== undefined ? sec.data.title : 'Drop Us A Message'}

                                        onChange={(e) => updateSectionData(sec.id, 'title', e.target.value)}

                                        placeholder="e.g. Drop Us A Message"

                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                      />

                                    </div>



                                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-2">

                                      <div className="flex justify-between items-center">

                                        <label className="text-[10px] font-bold text-slate-700 uppercase">

                                          General Support Email

                                        </label>

                                        <div className="flex items-center gap-1.5">

                                          <span className="text-[9px] font-bold text-gray-500">New Tab</span>

                                          <Switch

                                            checked={sec.data?.emailNewTab ?? true}

                                            onChange={(val) => updateSectionData(sec.id, 'emailNewTab', val)}

                                          />

                                        </div>

                                      </div>

                                      <input

                                        type="email"

                                        value={sec.data?.email !== undefined ? sec.data.email : 'info@britishhajjtravel.com'}

                                        onChange={(e) => updateSectionData(sec.id, 'email', e.target.value)}

                                        placeholder="info@britishhajjtravel.com"

                                        className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs font-mono text-slate-800 outline-none bg-white focus:border-primary"

                                      />

                                    </div>



                                    {/* <div>

                                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">

                                        Office Hours

                                      </label>

                                      <input

                                        type="text"

                                        value={sec.data?.officeHours !== undefined ? sec.data.officeHours : 'Mon–Sat, 9am – 7pm EST'}

                                        onChange={(e) => updateSectionData(sec.id, 'officeHours', e.target.value)}

                                        placeholder="Mon–Sat, 9am – 7pm EST"

                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"

                                      />

                                    </div> */}

                                  </div>



                                  {/* Group 2: Landlines & WhatsApp (Dynamic Lists) */}

                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col gap-4">

                                    <div className="flex items-center gap-2 pb-2 border-b border-slate-100">

                                      <div className="w-6 h-6 rounded-lg bg-emerald-50 text-primary flex items-center justify-center text-xs">

                                        <i className="fa-solid fa-phone"></i>

                                      </div>

                                      <span className="text-xs font-bold text-slate-800">2. Landlines &amp; WhatsApp Links</span>

                                    </div>



                                    {/* Sub-section A: Landlines List */}

                                    <div className="flex flex-col gap-2.5">

                                      <div className="flex justify-between items-center">

                                        <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1.5">

                                          <i className="fa-solid fa-phone-volume text-primary"></i> Landlines

                                        </label>

                                        <button

                                          type="button"

                                          onClick={() => {

                                            const currentList: any[] = (sec.data?.landlines && Array.isArray(sec.data.landlines))

                                              ? [...sec.data.landlines]

                                              : [

                                                { number: sec.data?.tollFree || '+44 795 7197 390', label: 'Toll Free / Main', openInNewTab: sec.data?.tollFreeNewTab ?? true },

                                                { number: sec.data?.localNum1 || '+44 177 2252 996', label: 'Local Line 2', openInNewTab: sec.data?.localNum1NewTab ?? true },

                                              ];

                                            currentList.push({ number: '', label: '', openInNewTab: true });

                                            updateSectionData(sec.id, 'landlines', currentList);

                                          }}

                                          className="text-[10px] font-bold bg-primary hover:bg-white hover:text-primary text-white px-2.5 py-1 rounded-md border-none cursor-pointer flex items-center gap-1 transition-colors"

                                        >

                                          <i className="fa-solid fa-plus text-[9px]"></i> Add Landline

                                        </button>

                                      </div>



                                      {(() => {

                                        const landlinesList: any[] = (sec.data?.landlines && Array.isArray(sec.data.landlines) && sec.data.landlines.length > 0)

                                          ? sec.data.landlines

                                          : [

                                            { number: sec.data?.tollFree !== undefined ? sec.data.tollFree : '+44 795 7197 390', label: 'Toll Free / Main', openInNewTab: sec.data?.tollFreeNewTab ?? true },

                                            { number: sec.data?.localNum1 !== undefined ? sec.data.localNum1 : '+44 177 2252 996', label: 'Local Line 2', openInNewTab: sec.data?.localNum1NewTab ?? true },

                                          ];



                                        return (

                                          <div className="flex flex-col gap-2">

                                            {landlinesList.map((item: any, lIdx: number) => (

                                              <div key={lIdx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-1.5">

                                                <div className="flex justify-between items-center">

                                                  <span className="text-[9px] font-bold text-gray-500 uppercase">

                                                    Landline #{lIdx + 1}

                                                  </span>

                                                  <div className="flex items-center gap-2">

                                                    <div className="flex items-center gap-1">

                                                      <span className="text-[9px] font-bold text-gray-500">New Tab</span>

                                                      <Switch

                                                        checked={item.openInNewTab ?? true}

                                                        onChange={(val) => {

                                                          const updated = [...landlinesList];

                                                          updated[lIdx] = { ...updated[lIdx], openInNewTab: val };

                                                          updateSectionData(sec.id, 'landlines', updated);

                                                        }}

                                                      />

                                                    </div>

                                                    {landlinesList.length > 1 && (

                                                      <button

                                                        type="button"

                                                        onClick={() => {

                                                          const updated = landlinesList.filter((_: any, i: number) => i !== lIdx);

                                                          updateSectionData(sec.id, 'landlines', updated);

                                                        }}

                                                        className="text-white hover:bg-red-700 bg-red border-none rounded p-1 cursor-pointer flex items-center justify-center transition-colors"

                                                        title="Remove Landline"

                                                      >

                                                        <Trash2 className="w-2.5 h-2.5" />

                                                      </button>

                                                    )}

                                                  </div>

                                                </div>

                                                <div className="grid grid-cols-2 gap-2">

                                                  <input

                                                    type="text"

                                                    value={item.number || ''}

                                                    onChange={(e) => {

                                                      const updated = [...landlinesList];

                                                      updated[lIdx] = { ...updated[lIdx], number: e.target.value };

                                                      updateSectionData(sec.id, 'landlines', updated);

                                                    }}

                                                    placeholder="Number (e.g. +44 795 7197 390"

                                                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-mono text-slate-800 outline-none bg-white focus:border-primary"

                                                  />

                                                  <input

                                                    type="text"

                                                    value={item.label || ''}

                                                    onChange={(e) => {

                                                      const updated = [...landlinesList];

                                                      updated[lIdx] = { ...updated[lIdx], label: e.target.value };

                                                      updateSectionData(sec.id, 'landlines', updated);

                                                    }}

                                                    placeholder="Label (e.g. Toll Free / Main)"

                                                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs text-slate-800 outline-none bg-white focus:border-primary"

                                                  />

                                                </div>

                                              </div>

                                            ))}

                                          </div>

                                        );

                                      })()}

                                    </div>



                                    {/* Sub-section B: WhatsApp Numbers List */}

                                    <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-100">

                                      <div className="flex justify-between items-center">

                                        <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1.5">

                                          <i className="fa-brands fa-whatsapp text-primary"></i> WhatsApp Numbers

                                        </label>

                                        <button

                                          type="button"

                                          onClick={() => {

                                            const currentList: any[] = (sec.data?.whatsappList && Array.isArray(sec.data.whatsappList))

                                              ? [...sec.data.whatsappList]

                                              : [

                                                { number: sec.data?.waReservation || '+44 795 7197 390', label: sec.data?.waReservationLabel || 'Reservation', openInNewTab: sec.data?.waReservationNewTab ?? true },

                                                { number: sec.data?.waVisa || '+44 177 2252 996', label: sec.data?.waVisaLabel || 'Saudi Visa', openInNewTab: sec.data?.waVisaNewTab ?? true },

                                              ];

                                            currentList.push({ number: '', label: '', openInNewTab: true });

                                            updateSectionData(sec.id, 'whatsappList', currentList);

                                          }}

                                          className="text-[10px] font-bold bg-primary hover:bg-white hover:text-primary text-white px-2.5 py-1 rounded-md border-none cursor-pointer flex items-center gap-1 transition-colors"

                                        >

                                          <i className="fa-solid fa-plus text-[9px]"></i> Add WhatsApp

                                        </button>

                                      </div>



                                      {(() => {

                                        const waList: any[] = (sec.data?.whatsappList && Array.isArray(sec.data.whatsappList) && sec.data.whatsappList.length > 0)

                                          ? sec.data.whatsappList

                                          : [

                                            { number: sec.data?.waReservation !== undefined ? sec.data.waReservation : '+44 795 7197 390', label: sec.data?.waReservationLabel !== undefined ? sec.data.waReservationLabel : 'Reservation', openInNewTab: sec.data?.waReservationNewTab ?? true },

                                            { number: sec.data?.waVisa !== undefined ? sec.data.waVisa : '+44 177 2252 996', label: sec.data?.waVisaLabel !== undefined ? sec.data.waVisaLabel : 'Saudi Visa', openInNewTab: sec.data?.waVisaNewTab ?? true },

                                          ];



                                        return (

                                          <div className="flex flex-col gap-2">

                                            {waList.map((item: any, wIdx: number) => (

                                              <div key={wIdx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-1.5">

                                                <div className="flex justify-between items-center">

                                                  <span className="text-[9px] font-bold text-gray-500 uppercase">

                                                    WhatsApp #{wIdx + 1}

                                                  </span>

                                                  <div className="flex items-center gap-2">

                                                    <div className="flex items-center gap-1">

                                                      <span className="text-[9px] font-bold text-gray-500">New Tab</span>

                                                      <Switch

                                                        checked={item.openInNewTab ?? true}

                                                        onChange={(val) => {

                                                          const updated = [...waList];

                                                          updated[wIdx] = { ...updated[wIdx], openInNewTab: val };

                                                          updateSectionData(sec.id, 'whatsappList', updated);

                                                        }}

                                                      />

                                                    </div>

                                                    {waList.length > 1 && (

                                                      <button

                                                        type="button"

                                                        onClick={() => {

                                                          const updated = waList.filter((_: any, i: number) => i !== wIdx);

                                                          updateSectionData(sec.id, 'whatsappList', updated);

                                                        }}

                                                        className="text-white hover:bg-red-700 bg-red border-none rounded p-1 cursor-pointer flex items-center justify-center transition-colors"

                                                        title="Remove WhatsApp"

                                                      >

                                                        <Trash2 className="w-2.5 h-2.5" />

                                                      </button>

                                                    )}

                                                  </div>

                                                </div>

                                                <div className="grid grid-cols-2 gap-2">

                                                  <input

                                                    type="text"

                                                    placeholder="Number (e.g. +44 795 7197 390)"

                                                    value={item.number || ''}

                                                    onChange={(e) => {

                                                      const updated = [...waList];

                                                      updated[wIdx] = { ...updated[wIdx], number: e.target.value };

                                                      updateSectionData(sec.id, 'whatsappList', updated);

                                                    }}

                                                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-mono text-slate-800 outline-none bg-white focus:border-primary"

                                                  />

                                                  <input

                                                    type="text"

                                                    placeholder="Label (e.g. Reservation)"

                                                    value={item.label || ''}

                                                    onChange={(e) => {

                                                      const updated = [...waList];

                                                      updated[wIdx] = { ...updated[wIdx], label: e.target.value };

                                                      updateSectionData(sec.id, 'whatsappList', updated);

                                                    }}

                                                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-xs text-slate-800 outline-none bg-white focus:border-primary"

                                                  />

                                                </div>

                                              </div>

                                            ))}

                                          </div>

                                        );

                                      })()}

                                    </div>

                                  </div>



                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col gap-3 lg:col-span-3 order-last">
                                    <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
                                      <span className="text-xs font-bold text-slate-800">4. Contact Button</span>
                                      <div className="flex items-center gap-2">
                                        <label htmlFor={`contact-button-visible-${sec.id}`} className="text-xs font-bold text-slate-700">Show Button</label>
                                        <Switch
                                          id={`contact-button-visible-${sec.id}`}
                                          checked={sec.data?.contactButtonVisible ?? false}
                                          onChange={(value) => updateSectionData(sec.id, 'contactButtonVisible', value)}
                                        />
                                      </div>
                                    </div>
                                    <p className="m-0 text-xs text-slate-500">Displayed beneath the WhatsApp details. Add button text and a link, then enable Show Button to display it.</p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                      <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                        Button Text
                                        <textarea
                                          rows={2}
                                          value={sec.data?.contactButtonText ?? 'Join our WhatsApp messaging service'}
                                          onChange={(e) => updateSectionData(sec.id, 'contactButtonText', e.target.value)}
                                          placeholder="Join our WhatsApp messaging service"
                                          className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold normal-case text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                                        />
                                      </label>
                                      <div className="flex flex-col gap-3">
                                        <label className="block text-[10px] font-bold text-slate-600 uppercase">
                                          Button Link
                                          <input
                                            type="text"
                                            value={sec.data?.contactButtonUrl ?? ''}
                                            onChange={(e) => updateSectionData(sec.id, 'contactButtonUrl', e.target.value)}
                                            placeholder="https://whatsapp.com/channel/..."
                                            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono normal-case text-slate-800 outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                                          />
                                        </label>
                                        <div className="flex items-center gap-2">
                                          <label htmlFor={`contact-button-new-tab-${sec.id}`} className="text-xs font-bold text-slate-700">Open in New Tab</label>
                                          <Switch
                                            id={`contact-button-new-tab-${sec.id}`}
                                            checked={sec.data?.contactButtonNewTab ?? true}
                                            onChange={(value) => updateSectionData(sec.id, 'contactButtonNewTab', value)}
                                          />
                                        </div>
                                      </div>
                                      <div className="md:col-span-2">
                                        <p className="mb-2 text-[10px] font-bold text-slate-600 uppercase">Button Icon (Optional)</p>
                                        <ImageUploadWidget
                                          value={sec.data?.contactButtonIcon ?? ''}
                                          onChange={(url) => updateSectionData(sec.id, 'contactButtonIcon', url)}
                                          compact
                                          hideManualUrl
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  {/* Group 3: Office Addresses */}

                                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col gap-3">

                                    <div className="flex items-center gap-2 pb-2 border-b border-slate-100">

                                      <div className="w-6 h-6 rounded-lg bg-emerald-50 text-primary flex items-center justify-center text-xs">

                                        <i className="fa-solid fa-location-dot"></i>

                                      </div>

                                      <span className="text-xs font-bold text-slate-800">3. Physical Office Locations</span>

                                    </div>



                                    {/* Head Office */}

                                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-2">

                                      <div className="flex justify-between items-center">

                                        <label className="text-[10px] font-bold text-slate-700 uppercase">

                                          Head Office Address

                                        </label>

                                        <div className="flex items-center gap-1.5">

                                          <span className="text-[9px] font-bold text-gray-500">New Tab</span>

                                          <Switch

                                            checked={sec.data?.headOfficeNewTab ?? true}

                                            onChange={(val) => updateSectionData(sec.id, 'headOfficeNewTab', val)}

                                          />

                                        </div>

                                      </div>

                                      <textarea

                                        value={sec.data?.headOffice !== undefined ? sec.data.headOffice : '1325 Eglinton Ave E Suite Number 218,\nMississauga, ON L4W 4L9, UK'}

                                        onChange={(e) => updateSectionData(sec.id, 'headOffice', e.target.value)}

                                        placeholder="1325 Eglinton Ave E Suite Number 218, Mississauga, ON L4W 4L9, UK"

                                        rows={2}

                                        className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs leading-relaxed text-slate-800 outline-none bg-white focus:border-primary"

                                      />

                                      <input

                                        type="text"

                                        placeholder="Google Maps URL (Optional: https://maps.app.goo.gl/...)"

                                        value={sec.data?.headOfficeMapUrl !== undefined ? sec.data.headOfficeMapUrl : 'https://maps.app.goo.gl/1BRUoBxtt4wWw58t6'}

                                        onChange={(e) => updateSectionData(sec.id, 'headOfficeMapUrl', e.target.value)}

                                        className="w-full px-2.5 py-1 rounded-md border border-slate-300 text-[11px] font-mono text-slate-700 outline-none bg-white focus:border-primary"

                                      />

                                    </div>



                                    {/* Branch Office */}

                                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-2">

                                      <div className="flex justify-between items-center">

                                        <label className="text-[10px] font-bold text-slate-700 uppercase">

                                          Branch Office Address

                                        </label>

                                        <div className="flex items-center gap-1.5">

                                          <span className="text-[9px] font-bold text-gray-500">New Tab</span>

                                          <Switch

                                            checked={sec.data?.branchOfficeNewTab ?? true}

                                            onChange={(val) => updateSectionData(sec.id, 'branchOfficeNewTab', val)}

                                          />

                                        </div>

                                      </div>

                                      <textarea

                                        value={sec.data?.branchOffice !== undefined ? sec.data.branchOffice : '22 Ontario St S,\nMilton, ON L9T 2M6, UK'}

                                        onChange={(e) => updateSectionData(sec.id, 'branchOffice', e.target.value)}

                                        placeholder="22 Ontario St S, Milton, ON L9T 2M6, UK"

                                        rows={2}

                                        className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-xs leading-relaxed text-slate-800 outline-none bg-white focus:border-primary"

                                      />

                                      <input

                                        type="text"

                                        placeholder="Google Maps URL (Optional: https://maps.app.goo.gl/...)"

                                        value={sec.data?.branchOfficeMapUrl !== undefined ? sec.data.branchOfficeMapUrl : 'https://maps.app.goo.gl/U6B4fci2Jas4sh6S6'}

                                        onChange={(e) => updateSectionData(sec.id, 'branchOfficeMapUrl', e.target.value)}

                                        className="w-full px-2.5 py-1 rounded-md border border-slate-300 text-[11px] font-mono text-slate-700 outline-none bg-white focus:border-primary"

                                      />

                                    </div>

                                  </div>

                                </div>

                              </div>

                            )}


                            {(sec.type === 'Testimonials') && (

                              <div className="flex flex-col bg-white">

                                <div className="flex justify-between items-center mb-4">

                                  <span className="text-xs font-bold text-slate-800">

                                    ⭐ TESTIMONIALS MANAGER

                                  </span>

                                  <button

                                    onClick={() => {

                                      const currentReviews = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [])];

                                      currentReviews.push({

                                        id: Date.now(),

                                        name: "New Reviewer",

                                        time: "Just now",

                                        avatar: "/img/round-logo.png",

                                        text: "Enter review text here..."

                                      });

                                      updateSectionData(sec.id, 'items', currentReviews);

                                    }}

                                    className="font-extrabold cursor-pointer"

                                  >

                                    + Add Review

                                  </button>

                                </div>



                                <div className="mb-6">

                                  <label className="block text-[9px] font-bold text-gray-500 mb-0.5">AUTOPLAY SPEED (MILLISECONDS)</label>

                                  <input

                                    type="number"

                                    value={sec.data?.autoplaySpeed || 3500}

                                    onChange={(e) => updateSectionData(sec.id, 'autoplaySpeed', e.target.value)}

                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"

                                    min="1000"

                                    step="500"

                                  />

                                </div>



                                {((sec.data?.items && Array.isArray(sec.data.items) && sec.data.items.length > 0) ? sec.data.items : [

                                  { id: 1, name: "Sample Name", time: "3 months ago", avatar: "/img/tamim.png", text: "Amazing experience..." }

                                ]).map((review: any, rIdx: number, allReviews: any[]) => (

                                  <div key={review.id || rIdx} className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 flex flex-col gap-2 relative mt-4">

                                    <div className="flex justify-between items-center">

                                      <span className="text-[10px] font-extrabold text-gray-500">REVIEW #{rIdx + 1}</span>

                                      <button

                                        onClick={() => {

                                          const reviews = [...allReviews];

                                          reviews.splice(rIdx, 1);

                                          updateSectionData(sec.id, 'items', reviews);

                                        }}

                                        className="border-0 bg-red-100 text-red rounded p-2 text-xs cursor-pointer hover:bg-red-200 transition-colors flex items-center gap-1 font-semibold"

                                        title="Remove Review"

                                      >

                                        <Trash2 className="h-4 w-4" />

                                      </button>

                                    </div>

                                    <div className="grid grid-cols-2 gap-4">

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">REVIEWER NAME</label>

                                        <input

                                          type="text"

                                          value={review.name || ''}

                                          onChange={(e) => {

                                            const reviews = [...allReviews];

                                            reviews[rIdx] = { ...reviews[rIdx], name: e.target.value };

                                            updateSectionData(sec.id, 'items', reviews);

                                          }}

                                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"

                                        />

                                      </div>

                                      <div>

                                        <label className="block text-[9px] font-bold text-gray-500 mb-0.5">TIME AGO</label>

                                        <input

                                          type="text"

                                          value={review.time || ''}

                                          onChange={(e) => {

                                            const reviews = [...allReviews];

                                            reviews[rIdx] = { ...reviews[rIdx], time: e.target.value };

                                            updateSectionData(sec.id, 'items', reviews);

                                          }}

                                          className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                        />

                                      </div>

                                    </div>

                                    <div className="mt-2">

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">AVATAR URL</label>

                                      <input

                                        type="text"

                                        value={review.avatar || ''}

                                        onChange={(e) => {

                                          const reviews = [...allReviews];

                                          reviews[rIdx] = { ...reviews[rIdx], avatar: e.target.value };

                                          updateSectionData(sec.id, 'items', reviews);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                    <div className="mt-2">

                                      <label className="block text-[9px] font-bold text-gray-500 mb-0.5">REVIEW TEXT</label>

                                      <textarea

                                        rows={3}

                                        value={review.text || ''}

                                        onChange={(e) => {

                                          const reviews = [...allReviews];

                                          reviews[rIdx] = { ...reviews[rIdx], text: e.target.value };

                                          updateSectionData(sec.id, 'items', reviews);

                                        }}

                                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-[11px]"

                                      />

                                    </div>

                                  </div>

                                ))}

                              </div>

                            )}







                          </div>

                        )}

                      </div>

                    ))}

                  </div>

                </div>

              )}



              {activeTab === 'richtext' && (

                <div>

                  <textarea

                    value={richText || ''}

                    onChange={(e) => setRichText(e.target.value)}

                    placeholder="Enter rich text page content here..."

                    rows={10}

                    className="w-full"

                  />

                </div>

              )}



              {activeTab === 'seo' && (

                <div className="flex flex-col gap-10">

                  <div className="flex flex-col gap-6">

                    <h3 className="text-lg font-bold text-slate-800 border-b border-slate-200 pb-2">Meta Information</h3>

                    <div>

                      <label className="block font-extrabold text-gray-500 text-xs mb-1">META TITLE</label>

                      <input type="text" value={metaTitle || ''} onChange={(e) => setMetaTitle(e.target.value)} className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-primary" />

                    </div>

                    <div>

                      <label className="block font-extrabold text-gray-500 text-xs mb-1">META DESCRIPTION</label>

                      <textarea rows={3} value={metaDescription || ''} onChange={(e) => setMetaDescription(e.target.value)} className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-primary" />

                    </div>

                  </div>



                  <div className="flex flex-col gap-6">

                    <h3 className="text-lg font-bold text-slate-800 border-b border-slate-200 pb-2">Sitemap & Indexing Settings</h3>

                    <SeoSettingsForm data={seoSettings} onChange={setSeoSettings} />

                  </div>

                </div>

              )}

            </div>

          </div>

        </div>



        {/* Right Column: Status Settings */}

        <div className="flex flex-col gap-5">

          {/* Status & Visibility Card */}

          <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs flex flex-col gap-4">

            <div className="flex items-center justify-between pb-3 border-b border-slate-100">

              <div>

                <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider block">{guideEditorMode ? 'GUIDE STATUS' : 'PAGE STATUS'}</span>

                <span className="text-[11px] text-white">Visibility on live website</span>

              </div>

              <select

                value={status}

                onChange={(e) => setStatus(e.target.value as any)}

                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:border-primary cursor-pointer shadow-2xs"

              >

                <option value="published">Published</option>

                <option value="draft">Draft</option>

              </select>

            </div>



            <div className="flex items-center justify-between pt-1">

              <div>

                <span className="text-xs font-extrabold text-slate-900 block">Show in menu</span>

                <span className="text-[11px] text-white font-medium">Include link in site header nav</span>

              </div>

              <Field orientation="horizontal">

                <Switch id="switch-show-in-menu" checked={showInMenu} onChange={setShowInMenu} />

              </Field>

            </div>



            <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] text-gray-500 font-medium">

              <span>⏱</span>

              <span>Auto-saves draft state dynamically</span>

            </div>

          </div>

        </div>



      </div>

      <div className="shared-section-portal">
      <ConfirmModal config={confirmConfig} onClose={() => setConfirmConfig(null)} />

      <AdminPackageDetailModal

        isOpen={!!activeDetailPopupModal}

        onClose={() => setActiveDetailPopupModal(null)}

        pkg={activeDetailPopupModal?.pkg}

        onSave={(updatedPkg) => {

          if (!activeDetailPopupModal) return;

          const { secId, pIdx } = activeDetailPopupModal;

          const sec = sections.find((s) => s.id === secId);

          if (sec) {

            const pkgs = [...((sec.data?.items && Array.isArray(sec.data.items)) ? sec.data.items : [])];

            pkgs[pIdx] = updatedPkg;

            updateSectionData(secId, 'items', pkgs);

          }

        }}

      />

      <SeoCenterModal

        isOpen={seoModalOpen && !processingMode}

        onClose={() => setSeoModalOpen(false)}

        pageData={{

          id: pageId || 1,

          title: title || 'Page',

          slug: slug || '/',

          metaTitle,

          metaDescription,

          bannerBgImage,

          sections,

        }}

        onSaveSuccess={() => {

          if (pageId) {

            (processingMode ? getVisaProcessingById(pageId) : getPageById(pageId)).then((p) => {

              if (p) {

                if (p.metaTitle) setMetaTitle(p.metaTitle);

                if (p.metaDescription) setMetaDescription(p.metaDescription);

              }
            });
          }
        }}
      />
      </div>
    </div>
  );
}



export default function PageBuilderPage() {
  const embeddedBuilder = useContext(PageSectionBuilderContext);
  if (embeddedBuilder) {
    return (
      <Suspense fallback={<div className="font-sans">Loading Section Editor...</div>}>
        <PageBuilderContent />
      </Suspense>
    );
  }
  return (
    <AdminLayout user={{ name: 'Admin', role: 'super_admin' }}>
      <Suspense fallback={<div className="font-sans">Loading Page Editor...</div>}>
        <PageBuilderContent />
      </Suspense>
    </AdminLayout>
  );
}
