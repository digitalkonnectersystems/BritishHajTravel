"use client";
import { filterSectionPackages } from "@/lib/sectionPackageSelection";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { getPackagesByType, getPackagesByIds } from "@/actions/packageActions";
import PackageBookingModal from "@/components/PackageBookingModal";
import PackageDetailModal from "@/components/PackageDetailModal";
import { getPackagePriceOptions, getLowestPriceOption } from '@/lib/packagePricing';
import HajjLandscapeCard from "@/components/HajjLandscapeCard";
import { isPackageCardVisible, isAccommodationVisible } from "@/lib/packageCardVisibility";
export default function HajjPackagesSection({
  data,
  initialPackages,
  pageData,
  columns = 4,
}: {
  data: any;
  initialPackages?: any;
  pageData?: any;
  columns?: 3 | 4;
}) {
  const pathname = usePathname();
  const eyebrow = data?.eyebrow || "LUXURY HAJJ PACKAGES";
  const title = data?.title || "Hajj Packages";
  const description =
    data?.description ||
    data?.subtext ||
    "";
  const isHajjListingPage =
    pathname === "/hajj-packages" ||
    pathname === "/nusuk-hajj-packages" ||
    pathname === "/hajj" ||
    pathname?.startsWith("/hajj") ||
    pageData?.slug === "/hajj-packages" ||
    pageData?.slug === "/nusuk-hajj-packages" ||
    pageData?.slug === "hajj-packages";
  const isHomepage =
    pathname === "/" ||
    pathname === "" ||
    pathname === "/home" ||
    pageData?.slug === "/" ||
    pageData?.slug === "" ||
    pageData?.slug === "/home" ||
    pageData?.slug === "home" ||
    (!isHajjListingPage && (!pathname || pathname === "/"));
  const [pkgs, setPkgs] = useState<any[]>(initialPackages || []);
  const visiblePkgs = filterSectionPackages(pkgs, data, "hajj");
  const [loading, setLoading] = useState(!initialPackages);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [selectedPkgForBooking, setSelectedPkgForBooking] = useState<any>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedPkgForDetail, setSelectedPkgForDetail] = useState<any>(null);
  useEffect(() => {
    const packageIds = data?.packageIds || [];
    if (isHajjListingPage) {
      if (initialPackages) { setPkgs(initialPackages); setLoading(false); return; }
      setLoading(true);
      getPackagesByType("hajj").then(setPkgs).catch(() => setPkgs([])).finally(() => setLoading(false));
      return;
    }
    if (data?.isDestinationSection && initialPackages) {
      setPkgs(initialPackages);
      setLoading(false);
      return;
    }
    // If we have initialPackages and no specific packageIds are selected, 
    // we don't need to fetch on mount, because the server already gave us all packages.
    if (initialPackages && packageIds.length === 0) {
      setPkgs(initialPackages);
      setLoading(false);
      return;
    }
    if (packageIds.length > 0) {
      getPackagesByIds(packageIds)
        .then((rows) => setPkgs(rows))
        .catch(() => setPkgs([]))
        .finally(() => setLoading(false));
    } else {
      getPackagesByType("hajj")
        .then((rows) => setPkgs(rows))
        .catch(() => setPkgs([]))
        .finally(() => setLoading(false));
    }
  }, [data?.packageIds, initialPackages, isHajjListingPage]);
  // Slider activates strictly when 5 or more packages are displayed.
  // For 1–4 packages, slider, loop, autoplay, and arrows are all disabled.
  const isSliderEnabled = !loading && visiblePkgs.length >= 5;
  const sliderLoop = data?.sliderLoop !== false;
  const slidesToScroll = Math.max(1, Math.min(4, Math.round(Number(data?.slidesToScroll) || 1)));
  const sliderSpeedMs = Math.max(100, Math.min(10000, Math.round(Number(data?.sliderSpeedMs) || 500)));
  const rawDelay = data?.sliderDelayMs;
  const sliderDelayMs =
    rawDelay === undefined || rawDelay === null || rawDelay === ''
      ? 4000
      : Math.max(0, Math.min(10000, Math.round(Number(rawDelay) || 0)));

  const [visibleCount, setVisibleCount] = useState(4);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // Match responsive breakpoints: 1 (mobile), 2 (md), 4 (xl)
  useEffect(() => {
    const updateVisibleCount = () => {
      const w = window.innerWidth;
      if (w >= 1280) setVisibleCount(4);
      else if (w >= 768) setVisibleCount(2);
      else setVisibleCount(1);
    };
    updateVisibleCount();
    window.addEventListener("resize", updateVisibleCount);
    return () => window.removeEventListener("resize", updateVisibleCount);
  }, []);

  const maxIndex = Math.max(0, visiblePkgs.length - visibleCount);
  const hasOverflow = isSliderEnabled && maxIndex > 0;
  const safeIndex = Math.min(currentIndex, maxIndex);
  const canGoPrevious = sliderLoop ? hasOverflow : safeIndex > 0;
  const canGoNext = sliderLoop ? hasOverflow : safeIndex < maxIndex;

  const slidePackages = useCallback(
    (direction: -1 | 1) => {
      if (!hasOverflow) return;
      setCurrentIndex((prev) => {
        const clamped = Math.min(prev, maxIndex);
        if (direction === 1) {
          if (clamped >= maxIndex) return sliderLoop ? 0 : maxIndex;
          return Math.min(maxIndex, clamped + slidesToScroll);
        }
        if (clamped <= 0) return sliderLoop ? maxIndex : 0;
        return Math.max(0, clamped - slidesToScroll);
      });
    },
    [hasOverflow, maxIndex, sliderLoop, slidesToScroll]
  );

  // Auto-advance timer (active only when 5+ packages and delay > 0)
  useEffect(() => {
    if (!hasOverflow || sliderDelayMs <= 0 || isPaused) return;
    const timer = window.setInterval(() => {
      slidePackages(1);
    }, sliderDelayMs);
    return () => window.clearInterval(timer);
  }, [hasOverflow, sliderDelayMs, isPaused, slidePackages]);

  const cardWidthPercent = 100 / visibleCount;
  const translatePercent = safeIndex * cardWidthPercent;

  const sectionClass = isHomepage
    ? "py-6 md:py-10 bg-white"
    : "py-6 md:py-10 bg-white";
  const packageGridClass = columns === 3
    ? "grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3"
    : "grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4";
  return (
    <section className={sectionClass}>
      <div className="max-w-[1400px] mx-auto px-5">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-center md:items-end mb-6 md:mb-10 gap-3 md:gap-6 text-center md:text-left">
          <div className="flex flex-col items-center md:items-start">
            <h3 className="eyebrow">{eyebrow}</h3>
            <h2 className="font-serif text-primary text-[clamp(1.5rem,2.2vw,2.25rem)] leading-[0.98]">{title}</h2>
          </div>
          <div className="max-w-sm text-ink-soft font-medium text-sm leading-relaxed md:border-l-2 border-gray-300 pl-0 md:pl-4">
            {description}
          </div>
        </div>
        {/* Loading skeleton */}
        {loading && (
          <div className={columns === 3 ? "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3" : "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4"}>
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-100 animate-pulse"
              >
                <div className="h-[240px] bg-gray-200" />
                <div className="p-6 space-y-4">
                  <div className="h-3 bg-gray-200 rounded w-1/3" />
                  <div className="h-4 bg-gray-200 rounded w-2/3" />
                  <div className="h-16 bg-gray-100 rounded-2xl" />
                  <div className="h-16 bg-gray-100 rounded-2xl" />
                  <div className="h-12 bg-red/30 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        )}
        {/* No packages configured */}
        {!loading && visiblePkgs.length === 0 && (
          <p className="text-center text-primary">
            No Hajj packages added to this section yet.
          </p>
        )}
        {/* Smooth transform carousel activates only when 5+ packages exist; 1–4 display in a static grid. */}
        {!loading && visiblePkgs.length > 0 && (
          <div
            className="relative"
            onMouseEnter={hasOverflow ? () => setIsPaused(true) : undefined}
            onMouseLeave={hasOverflow ? () => setIsPaused(false) : undefined}
            onFocusCapture={hasOverflow ? () => setIsPaused(true) : undefined}
            onBlurCapture={hasOverflow ? () => setIsPaused(false) : undefined}
          >
            <div className={isSliderEnabled ? "overflow-hidden -mx-2.5" : undefined}>
              <div
                role={isSliderEnabled ? "region" : undefined}
                aria-roledescription={isSliderEnabled ? "carousel" : undefined}
                aria-label="Hajj packages"
                className={
                  isSliderEnabled
                    ? "flex items-stretch transition-transform ease-in-out will-change-transform motion-reduce:transition-none"
                    : packageGridClass
                }
                style={
                  isSliderEnabled
                    ? {
                        transform: `translate3d(-${translatePercent}%, 0, 0)`,
                        transitionDuration: `${sliderSpeedMs}ms`,
                      }
                    : undefined
                }
              >
              {visiblePkgs.map((pkg: any, idx: number) => {
                let cd = pkg.cardData || {};
                if (typeof cd === 'string') {
                  try {
                    cd = JSON.parse(cd);
                  } catch (e) {
                    cd = {};
                  }
                }
                let detailData = pkg.detailPageData || {};
                if (typeof detailData === "string") {
                  try {
                    detailData = JSON.parse(detailData);
                  } catch {
                    detailData = {};
                  }
                }
                const heroImage =
                  cd.bannerImage ||
                  pkg.image ||
                  pkg.featuredImage ||
                  pkg.heroImage ||
                  "/uploads/sections/hajj_1.jpg";
                const cleanText = (value: unknown) => String(value ?? "").trim();
                const titleCandidate = String(
                  pkg.title || pkg.packageTitle || cd.packageTitle || ""
                ).trim();
                const packageTitle = data?.isDestinationSection && titleCandidate.length < 2
                  ? cleanText(pkg.destinationTitle)
                  : titleCandidate || cleanText(pkg.destinationTitle);
                const badgeTag = cleanText(cd.badgeTag || pkg.badgeTag || data?.badgeTag || pkg.destinationTitle);
                const duration = cleanText(cd.duration || pkg.badgeDuration || (pkg.durationDays ? `${pkg.durationDays} Days` : ""));
                const flightRoute = cleanText(cd.flightRoute || pkg.flightRoute);
                const operatorName = cleanText(cd.operatorName || pkg.operatorName);
                const operatorRating = cleanText(cd.operatorRating || pkg.operatorRating);
                const priceSubtext = cleanText(cd.priceSubtext || pkg.priceSubtext);
                const packageCode = cleanText(
                  cd.packageCode || pkg.packageCode || detailData.packageCode
                );
                const lowestPrice = getLowestPriceOption(getPackagePriceOptions(pkg));
                const price = !lowestPrice
                  ? cleanText(pkg.price || cd.price || 'Coming Soon')
                  : lowestPrice.priceStatus === 'tbc'
                    ? 'Coming Soon'
                    : lowestPrice.price.toLocaleString('en-CA', { maximumFractionDigits: 0 });
                const makkahHotel = cd.makkahHotel || pkg.makkahHotel;
                const madinahHotel = cd.madinahHotel || pkg.madinahHotel;
                const aziziyaHotel = cd.aziziyaHotel || pkg.aziziyaHotel;
                const minaHotel = cd.minaHotel || pkg.minaHotel;
                const isDurEnabled = (h: any) => {
                  if (!h) return false;
                  if (h.durationEnabled === false || h.enabled === false) return false;
                  return true;
                };
                const isBadgeEnabled = (h: any) => {
                  if (!h) return false;
                  if (h.badgeEnabled === false) return false;
                  return true;
                };
                const defaultAccommodations = [
                  {
                    isVisible: makkahHotel?.isVisible,
                    city: makkahHotel?.label || 'MAKKAH',
                    subtitle: makkahHotel?.name || '',
                    location: makkahHotel?.location || '',
                    badge: makkahHotel?.badge || '',
                    badgeIcon: makkahHotel?.badgeIcon || '',
                    badgeEnabled: isBadgeEnabled(makkahHotel),
                    nights: makkahHotel?.nights || '',
                    image: makkahHotel?.image || '',
                    durationEnabled: isDurEnabled(makkahHotel),
                  },
                  {
                    isVisible: madinahHotel?.isVisible,
                    city: madinahHotel?.label || 'MADINA',
                    subtitle: madinahHotel?.name || '',
                    location: madinahHotel?.location || '',
                    badge: madinahHotel?.badge || '',
                    badgeIcon: madinahHotel?.badgeIcon || '',
                    badgeEnabled: isBadgeEnabled(madinahHotel),
                    nights: madinahHotel?.nights || '',
                    image: madinahHotel?.image || '',
                    durationEnabled: isDurEnabled(madinahHotel),
                  },
                  {
                    isVisible: aziziyaHotel?.isVisible,
                    city: aziziyaHotel?.label || 'AZIZIYA',
                    subtitle: aziziyaHotel?.name || '',
                    location: aziziyaHotel?.location || '',
                    badge: aziziyaHotel?.badge || '',
                    badgeIcon: aziziyaHotel?.badgeIcon || '',
                    badgeEnabled: isBadgeEnabled(aziziyaHotel),
                    nights: aziziyaHotel?.nights || '',
                    image: aziziyaHotel?.image || '',
                    durationEnabled: isDurEnabled(aziziyaHotel),
                  },
                  {
                    isVisible: minaHotel?.isVisible,
                    city: minaHotel?.label || 'MINA',
                    subtitle: minaHotel?.name || '',
                    location: minaHotel?.location || '',
                    badge: minaHotel?.badge || '',
                    badgeIcon: minaHotel?.badgeIcon || '',
                    badgeEnabled: isBadgeEnabled(minaHotel),
                    nights: minaHotel?.nights || '',
                    image: minaHotel?.image || '',
                    durationEnabled: isDurEnabled(minaHotel),
                  }
                ].filter((acc) => {
                  // If fields are empty, do not display accommodation on frontend
                  return isAccommodationVisible(acc) && Boolean(acc.subtitle || acc.location || acc.image || (acc.durationEnabled && acc.nights) || (acc.badgeEnabled && acc.badge));
                });
                const inclusionsList = (Array.isArray(cd.inclusions)
                  ? cd.inclusions
                  : Array.isArray(pkg.inclusions) ? pkg.inclusions
                    : [
                      { icon: 'Plane', text: 'Return\nAir Tickets' },
                      { icon: 'FileCheck', text: 'Hajj Visa\nProcessing' },
                      { icon: 'Bed', text: 'Comfortable\nAccommodation' },
                      { icon: 'Utensils', text: 'All Meals\nIncluded' },
                      { icon: 'Bus', text: 'Transport in\nSaudi Arabia' },
                      { icon: 'MessageCircle', text: 'Guidance &\nSupport' },
                    ]).filter((inc: any) => cleanText(typeof inc === "string" ? inc : inc?.text));
                const eligibilityList = (Array.isArray(cd.eligibility)
                  ? cd.eligibility
                  : Array.isArray(pkg.eligibility) ? pkg.eligibility
                    : [
                      'British & U.S. citizens with Pakistani passports.',
                      'Pakistani passport holders with British PR or American Green Card.',
                      'All foreign passport holders with Pakistan passport.',
                      'Side trip to Pakistan or any other destination available with an additional cost.',
                    ]).map(cleanText).filter(Boolean);
                return (
                  <div
                    key={pkg.id ?? `hajj-${idx}`}
                    role={isSliderEnabled ? "group" : undefined}
                    aria-roledescription={isSliderEnabled ? "slide" : undefined}
                    aria-label={isSliderEnabled ? `Package ${idx + 1} of ${visiblePkgs.length}` : undefined}
                    className={isSliderEnabled ? "min-w-0 shrink-0 px-2.5" : "min-w-0"}
                    style={isSliderEnabled ? { flex: `0 0 ${cardWidthPercent}%` } : undefined}
                  >
                    <HajjLandscapeCard
                      heroImage={heroImage}
                      packageTitle={packageTitle}
                      badgeTag={data?.isDestinationSection ? "" : badgeTag}
                      duration={duration}
                      flightRoute={flightRoute}
                      packageCode={packageCode}
                      accommodations={defaultAccommodations}
                      inclusions={inclusionsList}
                      eligibility={eligibilityList}
                      operatorName={operatorName}
                      operatorRating={operatorRating}
                      priceSubtext={priceSubtext}
                      price={price}
                      priceStatus={lowestPrice?.priceStatus}
                      bookLabel={data?.isDestinationSection ? (cd.btnLabel || "Book Now") : (data?.buttonLabel || "BOOK NOW")}
                      onViewDetail={() => {
                        if (data?.isDestinationSection) {
                          if (pkg.destinationSlug) window.location.href = `/destinations/${pkg.destinationSlug}`;
                        } else if (pkg.slug) {
                          window.location.href = `/${pkg.slug}`;
                        } else if (pkg.btnLink) {
                          window.location.href = pkg.btnLink;
                        }
                      }}
                      onBook={() => {
                        setSelectedPkgForBooking(pkg);
                        setBookingModalOpen(true);
                      }}
                    />
                  </div>
                );
              })}
              </div>
            </div>
            {hasOverflow && (
              <>
                <button
                  type="button"
                  aria-label="Previous Hajj package"
                  onClick={() => slidePackages(-1)}
                  disabled={!canGoPrevious}
                  className="absolute left-0 top-1/2 z-20 flex h-11 w-11 -translate-x-1/4 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-primary shadow-lg transition hover:bg-primary hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white disabled:hover:text-primary md:-translate-x-1/2 cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next Hajj package"
                  onClick={() => slidePackages(1)}
                  disabled={!canGoNext}
                  className="absolute right-0 top-1/2 z-20 flex h-11 w-11 translate-x-1/4 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-primary shadow-lg transition hover:bg-primary hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white disabled:hover:text-primary md:translate-x-1/2 cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <PackageBookingModal
        isOpen={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        pkg={selectedPkgForBooking}
      />
      <PackageDetailModal
        isOpen={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        pkg={selectedPkgForDetail}
      />
    </section>
  );
}
