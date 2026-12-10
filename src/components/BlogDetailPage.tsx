import { getRelatedBlogs } from '@/actions/blogActions';
import { getCurrencyConfiguration } from '@/lib/currencyService';
import Link from 'next/link';
import BlogSidebarBookingForm from '@/components/BlogSidebarBookingForm';
import BlogEmbeddedForm from '@/components/BlogEmbeddedForm';
import UpcomingUmrahPackages from '@/components/UpcomingUmrahPackages';
import HajjPackagesSection from '@/components/HajjPackagesSection';
import { getPackagesByType } from '@/actions/packageActions';
import { RICH_TEXT_PROSE_CLASS } from '@/lib/richTextProseClass';
import { getBlogFeaturedImage } from '@/lib/blogImages';
import { getSeoIntelligenceSettings } from '@/actions/pageActions';
import { resolveCanonicalPublicOrigin } from '@/lib/urlResolver';
import { getBlogCanonicalRoute, toAbsoluteUrl } from '@/lib/seoMetadata';
import { normalizeBlogFaqs, getVisibleBlogFaqs } from '@/lib/blogFaq';
import { buildBlogStructuredData, serializeBlogStructuredData } from '@/lib/blogStructuredData';
import FaqSection from '@/components/FaqSection';
import { getLowestPriceOption, getPackagePriceOptions } from '@/lib/packagePricing';
import { isTbcPrice } from '@/lib/priceDisplay';
import { runtimeInfo, shouldTracePublicPath } from '@/lib/runtimeDiagnostics';
import PageSectionsRenderer from '@/components/PageSectionsRenderer';
import { loadCmsSectionContext } from '@/lib/cmsSectionContext';
import { BLOG_BUILTIN_SECTION_TYPES, isBlogBuiltinSection, normalizeBlogSections } from '@/lib/blogSections';

const CATEGORY_COLORS: Record<string, string> = {
  'Pilgrimage Guide': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  'Hajj Tips': 'bg-amber-100 text-amber-700 border-amber-200',
  'Umrah Guide': 'bg-teal-100 text-teal-700 border-teal-200',
  'Saudi Visa': 'bg-red text-white border-red',
  'Travel Tips': 'bg-purple-100 text-purple-700 border-purple-200',
  'News & Updates': 'bg-rose-100 text-rose-700 border-rose-200',
  'Spiritual Journey': 'bg-indigo-100 text-indigo-700 border-indigo-200',
};

function formatDate(d: any) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
}

function formatDateShort(d: any) {
  if (!d) return null;
  return new Date(d).toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
}

export default async function BlogDetailPage({ blog, slug }: { blog: any; slug: string }) {
  if (!blog || !blog.isPublished) return null;

  const currency = await getCurrencyConfiguration();
  const relatedBlogs = await getRelatedBlogs(slug, 6);

  const [umrahPackageRows, hajjPackageRows] = await Promise.all([
    getPackagesByType('umrah'),
    getPackagesByType('hajj'),
  ]);

  const umrahPackages = (umrahPackageRows || []).filter(
    (pkg: any) => pkg.status === 'available'
  );

  const hajjPackages = (hajjPackageRows || []).filter(
    (pkg: any) => pkg.status === 'available'
  );
  const showSidebarBookingForm = blog.showSidebarBookingForm !== false && blog.formKey !== 'blogSidebarForm';
  const showOtherArticles = blog.showOtherArticles !== false;
  const showUmrahPackages = blog.showUmrahPackages !== false;
  const showHajjPackages = blog.showHajjPackages !== false;
  const hasSidebarContent = showSidebarBookingForm || showOtherArticles || showUmrahPackages || showHajjPackages;
  const displayDate = formatDate(blog.publishedAt || blog.createdAt);
  const catClass = CATEGORY_COLORS[blog.category ?? ''] ?? 'bg-emerald-100 text-emerald-700 border-emerald-200';

  const faqSection = normalizeBlogFaqs(blog.faqs);
  const visibleFaqs = getVisibleBlogFaqs(faqSection);
  const blogSections = normalizeBlogSections(blog.sections);
  const customSections = blogSections.filter((section) => !isBlogBuiltinSection(section.type) && section.hidden !== true);
  const sectionContext = await loadCmsSectionContext(customSections);
  const seoIntelligence = await getSeoIntelligenceSettings();
  const origin = resolveCanonicalPublicOrigin(seoIntelligence);
  const pagePath = getBlogCanonicalRoute(blog, slug);
  const pageUrl = toAbsoluteUrl(pagePath, `/${slug}`, origin);
  if (shouldTracePublicPath(`/${slug}`)) runtimeInfo('blog.structured_data', {
    path: `/${slug}`, structuredDataPageUrl: pageUrl,
    featuredImagePresent: Boolean(blog.featuredImage),
    faqCount: visibleFaqs.length,
  });
  const jsonLd = buildBlogStructuredData({
    blog,
    pageUrl,
    imageUrl: toAbsoluteUrl(getBlogFeaturedImage(blog.featuredImage), '/', origin),
    logoUrl: toAbsoluteUrl('/img/logo.png', '/', origin),
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeBlogStructuredData(jsonLd) }} />

      {/* ── Hero Banner ── */}
      <section
        className="relative w-full min-h-[155px] sm:min-h-[200px] min-[1025px]:h-[200px] xl:h-[250px] flex items-center overflow-hidden bg-[#021c43] py-5 sm:py-4 xl:py-4"
        style={{
          backgroundImage: 'linear-gradient(90deg, rgba(3, 19, 65, 0.98) 40%, rgba(2, 14, 67, 0.2) 100%)',
        }}
      >
        <div className="relative z-10 mx-auto flex w-full max-w-[1400px] flex-col items-start px-5">
          <span className={`self-start text-[11px] font-extrabold px-3 py-1 rounded-full border mb-4 ${catClass}`}>
            {blog.category || 'Article'}
          </span>
          <h1 className="text-2xl md:text-4xl font-bold text-white leading-tight mb-4 drop-shadow-lg">
            {blog.title}
          </h1>
          {/* <div className="flex flex-wrap items-center gap-4 text-sm text-white/80">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-white font-bold text-xs border-2 border-white/30">
                {blog.authorName?.charAt(0) || 'K'}
              </span>
              <span className="font-semibold text-white">{blog.authorName || 'British Hajj Travel Editorial'}</span>
            </div>
            {displayDate && (
              <>
                <span className="text-white/40">·</span>
                <span>{displayDate}</span>
              </>
            )}
          </div> */}
          {displayDate && <span className="self-start date-display !text-white p-2 border border-red rounded-full bg-red">{displayDate}</span>}
        </div>
      </section>

      {/* ── Content Layout ── */}
      <section className="bg-blue-lt section-outer">
        <div className="section-inner">
          <div className={`grid grid-cols-1 gap-10 items-start ${hasSidebarContent ? 'lg:grid-cols-[1fr_340px]' : ''}`}>

            {/* ── Main Article Content ── */}
            <article>
              {/* Breadcrumb */}
              <nav className="flex items-center gap-2 text-sm text-primary mb-6">
                <Link href="/" className="text-[var(--ink-light)] hover:text-primary no-underline transition-colors">Home</Link>
                <span>›</span>
                <Link href="/blogs" className="text-[var(--ink-light)] hover:text-primary no-underline transition-colors">Blog</Link>
                <span>›</span>
                <span className="text-slate-600 font-medium max-sm:truncate max-sm:max-w-[200px]">{blog.title}</span>
              </nav>

              {blogSections.map((section) => {
                if (section.type === BLOG_BUILTIN_SECTION_TYPES.form) return (
                  <BlogEmbeddedForm key={section.id} formKey={blog.formKey} blogTitle={blog.title} sourcePage={`/${slug}`} />
                );
                if (section.type === BLOG_BUILTIN_SECTION_TYPES.packageCategories) return (
                  <div key={section.id}>
                    {blog.hajjPackageCategoryId != null && (
                      <div className="overflow-hidden rounded-2xl shadow-sm">
                        <HajjPackagesSection data={{ categoryId: blog.hajjPackageCategoryId }} columns={hasSidebarContent ? 3 : 4} />
                      </div>
                    )}
                    {blog.umrahPackageCategoryId != null && <UpcomingUmrahPackages data={{ categoryId: blog.umrahPackageCategoryId }} columns={hasSidebarContent ? 3 : 4} />}
                  </div>
                );
                if (section.type === BLOG_BUILTIN_SECTION_TYPES.content) return (
                  <div key={section.id}>
                    {blog.excerpt && (
                      <div className="bg-[var(--red-soft)] border-l-4 border-red rounded-r-2xl px-6 py-5 mb-8 shadow-sm">
                        <p className="text-base text-red italic leading-relaxed font-medium m-0">{blog.excerpt}</p>
                      </div>
                    )}
                    <div className="bg-white rounded-3xl shadow-sm p-8 md:p-10 overflow-hidden">
                      <img src={getBlogFeaturedImage(blog.featuredImage)} alt={blog.title} className="mx-auto mb-8 block w-full overflow-hidden rounded-2xl object-contain" />
                      <div className={`${RICH_TEXT_PROSE_CLASS} [&_table]:w-full [&_table]:border-collapse [&_table]:my-6 [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2 [&_td]:text-sm [&_th]:border [&_th]:border-slate-200 [&_th]:px-3 [&_th]:py-2 [&_th]:text-sm [&_th]:bg-slate-50 [&_th]:font-bold`} dangerouslySetInnerHTML={{ __html: blog.content || '<p>Content coming soon.</p>' }} />
                    </div>
                  </div>
                );
                if (section.type === BLOG_BUILTIN_SECTION_TYPES.faqs) return visibleFaqs.length > 0 ? (
                  <div key={section.id} className="mt-8 overflow-hidden rounded-3xl bg-white shadow-sm"><FaqSection data={{ ...faqSection, items: visibleFaqs }} /></div>
                ) : null;
                return (
                  <div key={section.id} className="my-8 overflow-hidden rounded-3xl">
                    <PageSectionsRenderer sections={[section]} pageData={{ ...blog, slug: `/${slug}` }} {...sectionContext} />
                  </div>
                );
              })}

              {/* Tags footer */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-ink">Tags:</span>
                {[blog.category, 'British Hajj Travel UK', 'Pilgrimage'].filter(Boolean).map((tag) => (
                  <span key={tag} className="text-sm px-3 py-1 rounded-full border-1 border-[var(--ink-light)]  text-[var(--ink-light)] font-medium">{tag}</span>
                ))}
              </div>

              {/* Back to blog */}
              <div className="max-sm:hidden max-lg:landscape:hidden mt-10 pt-6 border-t border-slate-100">
                <Link
                  href="/blogs"
                  className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:gap-3 transition-all no-underline"
                >
                  ← Back to All Articles
                </Link>
              </div>
            </article>

            {/* ── Sidebar ── */}
            {hasSidebarContent && <aside className="lg:top-6">
              {/* Booking Form Widget */}
              {showSidebarBookingForm && (
                <div className="mb-8">
                  <BlogSidebarBookingForm blogTitle={blog.title} />
                </div>
              )}

              {/* ── Related Posts ── */}
              {showOtherArticles && (
              <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center">
                  {/* <span className="w-1 h-5 bg-primary rounded-full inline-block" /> */}
                  <span className="text-xl font-extrabold m-0">Other Articles</span>
                </div>

                {relatedBlogs.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-gray-500">No other articles yet.</div>
                ) : (
                  <div
                    className="divide-y divide-slate-50 overflow-y-auto"
                    style={{ maxHeight: '520px' }}
                  >
                    {/* First 4 always visible */}
                    {relatedBlogs.slice(0, 4).map((post) => (
                      <RelatedCard key={post.id} post={post} />
                    ))}
                    {/* Remaining scroll naturally within container */}
                    {relatedBlogs.slice(4).map((post) => (
                      <RelatedCard key={post.id} post={post} />
                    ))}
                  </div>
                )}

                {/* View all CTA */}
                <div className="px-5 py-4 border-t border-slate-100">
                  <Link
                    href="/blogs"
                    className="block w-full text-center text-xs font-bold text-primary py-2.5 rounded-md border border-primary/20 text-[11px] font-extrabold text-primary hover:bg-primary hover:text-white hover:border-primary transition-all no-underline"
                  >
                    View All Articles →
                  </Link>
                </div>
              </div>
              )}

              {/* Umrah Packages */}
              {showUmrahPackages && <div className="mt-8">
                <SidebarPackageSection
                  currency={currency}
                  title="Umrah Packages"
                  packages={umrahPackages}
                  emptyText="No Umrah packages available."
                />
              </div>}

              {/* Hajj Packages */}
              {showHajjPackages && <div className="mt-8">
                <SidebarPackageSection
                  currency={currency}
                  title="Hajj Packages"
                  packages={hajjPackages}
                  emptyText="No Hajj packages available."
                />
              </div>}

            </aside>}
          </div>
        </div>
      </section>
    </>
  );
}


function SidebarPackageSection({
  title,
  packages,
  emptyText,
  currency,
}: {
  title: string;
  packages: any[];
  emptyText: string;
  currency: { symbol: string; locale: string };
}) {
  return (
    <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <span className="text-lg font-extrabold text-ink">{title}</span>
        <span className="text-[10px] border border-red px-2 rounded-full py-1 px-2 bg-red-lt/10 font-bold uppercase tracking-wider text-red">
          {packages.length} Available
        </span>
      </div>

      {packages.length === 0 ? (
        <div className="px-5 py-6 text-center text-xs text-gray-500">
          {emptyText}
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {packages.map((pkg: any) => {
            let cardData: any = pkg.cardData || {};

            if (typeof cardData === 'string') {
              try {
                cardData = JSON.parse(cardData);
              } catch {
                cardData = {};
              }
            }

            const image =
              cardData?.bannerImage ||
              pkg.featuredImage ||
              '/img/saudi-visa-1.webp';

            const lowestPrice = getLowestPriceOption(getPackagePriceOptions(pkg));
            const comingSoon = lowestPrice
              ? lowestPrice.priceStatus === 'tbc'
              : isTbcPrice(pkg.startingPrice);
            const numericPrice = lowestPrice
              ? (lowestPrice.priceStatus === 'numeric' ? lowestPrice.price : null)
              : (pkg.startingPrice !== null && pkg.startingPrice !== undefined && String(pkg.startingPrice).trim() !== '' && !comingSoon
                ? Number(pkg.startingPrice)
                : null);
            const price = numericPrice !== null && Number.isFinite(numericPrice)
              ? numericPrice.toLocaleString(currency.locale, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 0,
              })
              : null;
            const displayPrice = comingSoon
              ? 'Coming Soon'
              : price
                ? `${currency.symbol} ${price}`
                : null;

            return (
              <div key={pkg.id} className="p-4">
                <div className="flex gap-3">
                  <Link
                    href={`/${pkg.slug}`}
                    className="relative w-24 h-20 shrink-0 rounded-xl overflow-hidden bg-slate-100 no-underline"
                  >
                    <img
                      src={image}
                      alt={pkg.title || title}
                      className="w-full h-full object-cover"
                    />
                  </Link>

                  <div className="flex-1 min-w-0">
                    <Link
                      href={`/${pkg.slug}`}
                      className="block text-sm font-extrabold text-slate-800 leading-snug hover:text-primary transition-colors no-underline line-clamp-2"
                    >
                      {pkg.title}
                    </Link>

                    <div className="mt-1.5">
                      <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wide">
                        From
                      </span>
                      <div className="text-sm font-black text-red flex items-center gap-1.5">
                        {displayPrice || "Price on request"}
                        {price && !comingSoon}
                      </div>
                    </div>
                  </div>
                </div>

                <Link
                  href={`/${pkg.slug}`}
                  className="mt-3 flex w-full items-center justify-center rounded-md border border-primary/20 py-2.5 text-[11px] font-extrabold text-primary hover:bg-primary hover:text-white hover:border-primary transition-all no-underline"
                >
                  View Details →
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Related Post Card ─────────────────────────────────────────────────────
function RelatedCard({ post }: { post: any }) {
  const displayDate = formatDateShort(post.publishedAt || post.createdAt);
  return (
    <Link
      href={`/${post.slug}`}
      className="group flex gap-3 p-4 hover:bg-slate-50 transition-colors no-underline"
    >
      {/* Thumbnail */}
      <div className="relative flex-shrink-0 w-16 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-100">
        <img
          src={getBlogFeaturedImage(post.featuredImage)}
          alt={post.title}
          className="w-full h-full object-cover"
        />
      </div>
      {/* Text */}
      <div className="flex-1 min-w-0">
        <h3 className="text-sm font-bold text-slate-800 leading-snug line-clamp-2 group-hover:text-primary transition-colors mb-1">
          {post.title}
        </h3>
        {displayDate && (
          <span className="text-[12px] text-[var(--ink-light)]">{displayDate}</span>
        )}
      </div>
    </Link>
  );
}
