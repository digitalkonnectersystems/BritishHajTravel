"use client";
import { MediaImg } from '@/components/MediaImage';
import { useCurrency } from "@/components/CurrencyProvider";
import { isTbcPrice } from "@/lib/priceDisplay";

export type HajjCardAccommodation = {
  city: string;
  subtitle?: string;
  location?: string;
  badge?: string;
  badgeIcon?: string;
  badgeEnabled?: boolean;
  nights?: string;
  image?: string;
  durationEnabled?: boolean;
};

export type HajjLandscapeCardProps = {
  heroImage: string;
  packageTitle: string;
  badgeTag?: string;
  duration?: string;
  flightRoute?: string;
  packageCode?: string;
  accommodations: HajjCardAccommodation[];
  inclusions: any[];
  eligibility: string[];
  operatorName?: string;
  operatorRating?: string;
  priceSubtext?: string;
  price?: string;
  priceStatus?: "numeric" | "tbc";
  bookLabel: string;
  onViewDetail: () => void;
  onBook: () => void;
};

/** Hajj package card with a subtle Hajj-specific treatment alongside Umrah cards. */
export default function HajjLandscapeCard({
  heroImage,
  packageTitle,
  badgeTag,
  duration,
  priceSubtext,
  price,
  priceStatus,
  bookLabel,
  onViewDetail,
  onBook,
}: HajjLandscapeCardProps) {
  const currency = useCurrency();
  // Price status must be checked explicitly: numeric 0 and TBC both store 0.00.
  const comingSoon = isTbcPrice(price, priceStatus);
  const displayPrice = comingSoon
    ? "Coming Soon"
    : price && /^(?:CAD|GBP|USD|EUR|SAR|PKR|£|\$|€)\s*/i.test(price)
      ? `${currency.symbol} ${price.replace(/^(?:CAD|GBP|USD|EUR|SAR|PKR|£|\$|€)\s*/i, "")}`
      : price && /^\d[\d,.]*$/.test(price)
        ? `${currency.symbol} ${price}`
        : price;
  return (
    <article className="group flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#d1d1d1] border-t-4 border-t-red bg-white ">
      <div className="relative h-44 shrink-0 overflow-hidden bg-[#071a45] sm:h-48">
        {heroImage ? (
          <MediaImg
            src={heroImage}
            alt={packageTitle}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#071a45] via-[#133877] to-[#27599a]" />
        )}
        <span className="absolute top-4 left-4 bg-white px-3 py-1 rounded-full uppercase text-[10px] font-black text-gray-800 tracking-wider">
          {badgeTag || "HAJJ 2027"}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="text-gray-500 text-xs font-bold uppercase tracking-widest mb-2">
          {duration || "HAJJ 2027"}
        </div>
        <h3 title={packageTitle} className="text-lg md:text-xl text-primary font-serif mb-2">
          {packageTitle}
        </h3>
        <div className="mt-auto -mx-4 -mb-4 border-t border-[#e5ebf4] bg-[#f4f7fb] p-4">
          <span className="text-xs font-semibold text-ink-soft font-semibold">
            {priceSubtext || "Starting From"}
          </span>
          <p className="mb-4 text-lg font-black text-red flex items-center gap-2" title={displayPrice || "Price on request"}>
            {displayPrice || "Price on request"}
            {price && !comingSoon && <span className="text-sm font-medium text-ink-soft">/ Person</span>}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onViewDetail}
              className="block flex-1 rounded-md border-2 border-primary py-3 text-center text-xs font-black uppercase tracking-widest text-primary transition-colors hover:bg-primary hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              View Detail
            </button>
            <button
              type="button"
              onClick={onBook}
              title={bookLabel}
              className="block flex-1 cursor-pointer rounded-md border-2 border-transparent bg-red py-3 text-center text-xs font-black uppercase tracking-widest text-white transition-colors hover:border-red hover:bg-white hover:text-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red"
            >
              {bookLabel}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
