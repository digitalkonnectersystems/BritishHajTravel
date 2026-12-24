import { MediaImg } from '@/components/MediaImage';

export interface WhatsAppCommunityButtonData {
  contactButtonVisible?: boolean;
  contactButtonText?: string;
  contactButtonUrl?: string;
  contactButtonIcon?: string;
  contactButtonNewTab?: boolean;
}

export default function WhatsAppCommunityButton({ data }: { data: WhatsAppCommunityButtonData }) {
  const text = (data.contactButtonText ?? 'Join our WhatsApp messaging service').trim();
  const url = data.contactButtonUrl?.trim();
  if (!data.contactButtonVisible || !text || !url) return null;

  return (
    <a
      href={url}
      target={data.contactButtonNewTab ?? true ? '_blank' : '_self'}
      rel={data.contactButtonNewTab ?? true ? 'noopener noreferrer' : undefined}
      className="mt-4 inline-flex w-fit max-w-full items-center gap-3 rounded-md border-2 border-[#4cca5b] bg-[#c5f6cb] p-3 text-left !text-[var(--ink)] no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ink)]"
    >
      {data.contactButtonIcon && (
        <MediaImg
          src={data.contactButtonIcon}
          alt=""
          decorative
          width={48}
          height={48}
          className="h-12 w-12 shrink-0 object-contain"
        />
      )}
      <span className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere] text-base font-semibold leading-snug">
        {text}
      </span>
    </a>
  );
}
