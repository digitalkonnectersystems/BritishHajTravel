"use client";
import { MediaImg } from '@/components/MediaImage';
import { useCurrency } from "@/components/CurrencyProvider";
import { filterSectionPackages } from "@/lib/sectionPackageSelection";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import * as LucideIcons from "lucide-react";
import DynamicIcon from "@/components/ui/DynamicIcon";
import { formatTravelMonth } from "@/lib/packageHelpers";
import { getPackagesByType, getPackagesByIds } from "@/actions/packageActions";
import { isPackageCardVisible } from "@/lib/packageCardVisibility";
import PackageBookingModal from "@/components/PackageBookingModal";
export default function UpcomingUmrahPackages({
  data,
  initialPackages,
  pageData,
  onBookNow,
  hideFooterLink = false,
  columns = 4,
}: {
  data: any;
  initialPackages?: any;
  pageData?: any;
  onBookNow?: (pkg: any) => void;
  hideFooterLink?: boolean;
  columns?: 3 | 4;
}) {
  const pathname = usePathname();
  const eyebrow = data?.eyebrow || "EXCLUSIVE UPCOMING";
  const title = data?.title || "Umrah Packages<br />from UK";
  const description =
    data?.description ||
    data?.subtext ||
    "";

  const isUmrahListingPage =
    pathname === "/umrah-packages" ||
    pathname === "/umrah" ||
    pathname?.startsWith("/umrah") ||
    pageData?.slug === "/umrah-packages" ||
    pageData?.slug === "umrah-packages";

  const isHomepage =
    pathname === "/" ||
    pathname === "" ||
    pathname === "/home" ||
    pageData?.slug === "/" ||
    pageData?.slug === "" ||
    pageData?.slug === "/home" ||
    pageData?.slug === "home" ||
    (!isUmrahListingPage && (!pathname || pathname === "/"));

  const currencySettings = useCurrency();
  const [pkgs, setPkgs] = useState<any[]>(initialPackages || []);
  const [loading, setLoading] = useState(!initialPackages);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [selectedPkgForBooking, setSelectedPkgForBooking] = useState<any>(null);

  useEffect(() => {
    const packageIds = data?.packageIds || [];

    // Load the full type data, then apply the admin-selected category and IDs.
    if (isUmrahListingPage) {
      if (initialPackages) {
        setPkgs(initialPackages);
        setLoading(false);
        return;
      }

      setLoading(true);
      getPackagesByType("umrah")
        .then((rows) => setPkgs(rows))
        .catch(() => setPkgs([]))
        .finally(() => setLoading(false));
      return;
    }

    // On other pages, keep supporting manually selected packages.
    if (initialPackages && packageIds.length === 0) {
      setPkgs(initialPackages);
      setLoading(false);
      return;
    }

    setLoading(true);

    if (packageIds.length > 0) {
      getPackagesByIds(packageIds)
        .then((rows) => setPkgs(rows))
        .catch(() => setPkgs([]))
        .finally(() => setLoading(false));
    } else {
      getPackagesByType("umrah")
        .then((rows) => setPkgs(rows))
        .catch(() => setPkgs([]))
        .finally(() => setLoading(false));
    }
  }, [data?.packageIds, initialPackages, pathname, isUmrahListingPage]);

  // Use only packages selected through the page section and matching category.
  const visiblePkgs = filterSectionPackages(pkgs, data, "umrah");
  const displayedPkgs = isHomepage ? visiblePkgs.slice(0, 4) : visiblePkgs;
  const sectionBgClass = isUmrahListingPage ? "bg-blue-lt" : isHomepage ? "bg-white" : (pathname === "/" ? "bg-white" : "bg-blue-lt");
  const packageGridClass = columns === 3
    ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-3 gap-5 items-stretch mb-6 md:mb-10"
    : "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5 items-stretch mb-6 md:mb-10";

  return (
    // <section className={`py-10  ${sectionBgClass} bg-[#f4f7fb]`}>
    <section className={`py-6 md:py-10 bg-[#f4f7fb] md:pb-0 pb-0`}>
      <div className="max-w-[1400px] mx-auto px-5">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-center md:items-end mb-6 md:mb-10 gap-3 md:gap-6 text-center md:text-left">
          <div className="flex flex-col items-center md:items-start">
            <h3 className="eyebrow">{eyebrow}</h3>
            <h2
              className="font-serif text-primary text-[clamp(1.5rem,2.2vw,2.25rem)] leading-[0.98]"
              dangerouslySetInnerHTML={{ __html: title }}
            />
          </div>
          <div className="max-w-sm text-ink-soft font-medium text-sm leading-relaxed md:border-l-2 border-gray-300 pl-0 md:pl-4">
            {description}
          </div>
        </div>

        {/* Loading skeleton */}
        {loading && (
          <div className={columns === 3 ? "grid grid-cols-1 md:grid-cols-3 gap-6" : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6"}>
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-white border border-gray-200 rounded-3xl overflow-hidden animate-pulse"
              >
                <div className="h-48 bg-gray-200" />
                <div className="p-8 space-y-4">
                  <div className="h-3 bg-gray-200 rounded w-1/3" />
                  <div className="h-5 bg-gray-200 rounded w-2/3" />
                  <div className="h-5 bg-gray-100 rounded w-1/2" />
                  <div className="h-24 bg-gray-100 rounded" />
                  <div className="h-12 bg-red/30 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* No packages */}
        {!loading && visiblePkgs.length === 0 && (
          <p className="text-center text-ink-lt py-12">
            No Umrah packages added to this section yet.
          </p>
        )}

        {/* Packages Grid */}
        {!loading && visiblePkgs.length > 0 && (
          <div className={packageGridClass}>
            {displayedPkgs.map((pkg: any, idx: number) => {
              let cd = pkg.cardData || {};
              if (typeof cd === 'string') {
                try {
                  cd = JSON.parse(cd);
                } catch (e) {
                  cd = {};
                }
              }
              // Apply gold style automatically to every even-numbered card (2nd, 4th, etc.) based on order index
              const isGold = idx % 2 !== 0;
              const heroImage =
                cd.bannerImage || pkg.featuredImage || "";
              const starRating = pkg.starRating || cd.starRating || "5 Star";
              const month = pkg.month || "";
              const packagePrices = Array.isArray(cd.packagePrices) ? cd.packagePrices : [];
              const quadPrice = packagePrices.find((item: any) => /quad/i.test(item.packageType || item.type || ""));
              const price = (quadPrice?.priceStatus === "tbc" || String(pkg.startingPrice || "").toLowerCase() === "tbc")
                ? "Coming Soon"
                : pkg.startingPrice
                  ? Number(pkg.startingPrice).toLocaleString("en-GB", {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0,
                  })
                  : "";
              const buttonUrl = `/package/${pkg.slug}`;
              const buttonText = cd.btnLabel || "BOOK NOW";

              // Parse inclusions: stored as JSON string or array
              let includes: string[] = [];
              if (cd.includes && Array.isArray(cd.includes)) {
                includes = cd.includes;
              } else if (pkg.inclusions) {
                try {
                  const parsed = JSON.parse(pkg.inclusions);
                  includes = Array.isArray(parsed)
                    ? parsed.map((item: any) =>
                      typeof item === "string" ? item : item.text || ""
                    )
                    : [];
                } catch {
                  includes = [];
                }
              }

              return (
                <div
                  key={pkg.id || idx}
                  className={`${isGold
                    ? "bg-primary hover:bg-primary/90 transition duration-400 shadow-[0_8px_30px_rgb(0,0,0,0.12)] mt-0"
                    : "hover:bg-[#ebefff] transition-[transform,box-shadow] duration-400 border-1 border-[#ccc] transition duration-400 bg-white shadow-[0_8px_30px_rgb(0,0,0,0.08)]"
                    } rounded-2xl md:rounded-3xl overflow-hidden flex flex-col`}
                >
                  <div className="relative h-48 w-full">
                    {heroImage && (
                      <MediaImg
                        src={heroImage}
                        alt={pkg.title}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute top-4 left-4 bg-white px-3 py-1 rounded-full uppercase text-[10px] font-black text-gray-800 tracking-wider">
                      {starRating}
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col">
                    <div
                      className={`${isGold ? "text-white/90" : "text-gray-500"
                        } text-xs font-bold uppercase tracking-widest mb-2`}
                    >
                      {formatTravelMonth(month) || month}
                    </div>
                    <h3 className={`text-lg md:text-xl font-serif mb-3 ${isGold ? "text-white" : "text-primary"}`}>
                      {pkg.title}
                    </h3>
                    <span className={`text-xs font-semibold ${isGold ? "text-white/85" : "text-ink-soft"}`}>
                      Starting From
                    </span>
                    <div
                      className={`${isGold ? "text-white" : "text-red"
                        } flex items-center gap-2 mb-4 text-lg font-black`}
                    >
                      {price === "Coming Soon" ? "" : currencySettings.symbol} {price}{" "}
                      <span
                        className={`text-sm font-medium ${isGold ? "text-white/80" : "text-ink-soft"
                          }`}
                      >
                        / Person
                      </span>
                    </div>

                    {/* <div className={`incl-label ${isGold ? "text-white" : "text-ink-soft"}`}>
                      PACKAGE INCLUDES
                    </div>
                    <ul className="space-y-4 mb-8 flex-1">
                      {includes.map((inc: any, i: number) => {
                        let iconName = "CheckCircle";
                        let text = "";
 
                        if (typeof inc === 'string') {
                          text = inc;
                          const firstWord = text.split(" ")[0].toLowerCase();
                          if (firstWord === "return" || firstWord === "flights")
                            iconName = "Plane";
                          else if (firstWord === "luxury" || firstWord === "transport")
                            iconName = "Bus";
                          else if (firstWord === "free" || firstWord === "ihram")
                            iconName = "Gift";
                          else if (firstWord === "registration" || firstWord === "visa")
                            iconName = "FileText";
                          else if (firstWord === "imam" || firstWord === "guide")
                            iconName = "Users";
                          else if (firstWord === "5" || firstWord === "hotel")
                            iconName = "Hotel";
                        } else {
                          text = inc.text || "";
                          iconName = inc.icon || "CheckCircle";
                        }
 
                        return (
                          <li
                            key={i}
                            className={`flex gap-3 text-sm ${isGold ? "text-white" : "text-ink-soft"
                              }`}
                          >
                            <DynamicIcon
                              name={iconName}
                              className={`w-4 h-4 shrink-0 ${isGold ? "text-white" : "text-ink-soft"
                                }`}
                            />{" "}
                            <span className="leading-tight">{text}</span>
                          </li>
                        );
                      })}
                    </ul> */}

                    <div className="flex gap-2">
                      <a
                        href={`/package/${pkg.slug}`}
                        className={`flex-1 py-3 text-center text-xs font-black rounded-md uppercase tracking-widest transition-colors block border-2 ${isGold
                          ? "border-white text-white hover:bg-white hover:border-primary hover:text-primary"
                          : "border-primary text-primary hover:bg-primary hover:text-white"
                          }`}
                      >
                        View Detail
                      </a>
                      <button
                        onClick={() => {
                          if (onBookNow) {
                            onBookNow(pkg);
                          } else {
                            setSelectedPkgForBooking(pkg);
                            setBookingModalOpen(true);
                          }
                        }}
                        className={`flex-1 py-3 text-center text-xs font-black rounded-md uppercase tracking-widest transition-colors block border-2 border-transparent cursor-pointer ${isGold
                          ? "bg-red hover:bg-white hover:border-red text-white hover:text-red"
                          : "bg-red hover:bg-white hover:border-red text-white hover:text-red"
                          }`}
                      >
                        {buttonText}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!hideFooterLink && pathname !== "/umrah-packages" && (
          <div className="flex justify-center">
            <a
              href="/umrah-packages"
              className="px-8 py-3.5 border-2 border-red text-red font-bold text-xs uppercase tracking-widest rounded-md hover:bg-red hover:text-white transition-all flex items-center gap-3 mb-8"
            >
              SEE ALL PACKAGES <span>→</span>
            </a>
          </div>
        )}
      </div>

      {!onBookNow && <PackageBookingModal
        isOpen={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        pkg={selectedPkgForBooking}
      />}
    </section>
  );
}
