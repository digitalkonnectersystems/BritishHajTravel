'use client';

import Image from '@/components/MediaImage';
import Link from 'next/link';
import { getBlogFeaturedImage } from '@/lib/blogImages';

function formatDate(value: unknown) {
  if (!value) return '';
  const date = new Date(value as string | number | Date);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export default function LatestBlogsSection({ data, blogs, isHomepage = false }: { data?: any; blogs?: any[]; isHomepage?: boolean }) {
  const limit = Number(data?.limit) > 0 ? Number(data.limit) : 6;
  const visibleBlogs = (blogs || [])
    .filter((blog) => typeof blog.slug === 'string' && blog.slug.trim() !== '')
    .slice(0, isHomepage ? 3 : limit);
  const bgImage = (data?.backgroundImage || data?.image || '').trim();

  return (
    <section
      className="bht-blog-section bg-primary py-6 md:py-10 bg-center bg-cover bg-no-repeat bg-fixed"
      style={
        bgImage
          ? {
              backgroundImage: `linear-gradient(rgba(2, 14, 67, 0.70), rgba(2, 14, 67, 0.85)), url("${bgImage
                .replace(/\\/g, '/')
                .replace(/"/g, '\\"')}")`,
            }
          : undefined
      }
    >
      <div className="max-w-[1400px] mx-auto px-5">
        <div className="text-center mb-8">
          {data?.eyebrow && <span className="eyebrow block w-fit mx-auto text-center">{data.eyebrow}</span>}
          <h2 className="font-serif text-primary text-[clamp(1.5rem,2.2vw,2.25rem)] leading-[0.98] text-white">{data?.title || 'Articles, Tips & Spiritual Insights'}</h2>
          {data?.description && <p className="normal-text max-w-2xl mx-auto mt-3">{data.description}</p>}
        </div>

        {visibleBlogs.length === 0 ? (
          <p className="text-center text-white py-10">Articles coming soon.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {visibleBlogs.map((blog) => (
              <Link
                key={blog.id}
                href={`/${blog.slug}`}
                className="group flex flex-col overflow-hidden bg-white border border-slate-100 rounded-3xl shadow-sm no-underline"
              >
                <div className="relative aspect-[1.75] overflow-hidden bg-slate-100">
                  <Image
                    src={getBlogFeaturedImage(blog.featuredImage)}
                    alt={blog.title || 'Blog article'}
                    fill
                    unoptimized
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="flex flex-col flex-1 p-5">
                  {data?.showDate !== false && formatDate(blog.publishedAt || blog.createdAt) && (
                    <span className="date-display !text-red mb-2">
                      {formatDate(blog.publishedAt || blog.createdAt)}
                    </span>
                  )}
                  <h3 className="text-xl font-bold text-primary leading-snug line-clamp-2 group-hover:text-red transition-colors">
                    {blog.title}
                  </h3>
                  {data?.showExcerpt !== false && blog.excerpt && (
                    <p className="normal-text mt-2 line-clamp-3">{blog.excerpt}</p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}

        {isHomepage && (
          <div className="flex justify-center mt-6 md:mt-10">
            <Link
              href="/blogs"
              className="px-8 py-3.5 border-2 border-white text-white font-bold text-xs uppercase tracking-widest rounded-md hover:bg-white hover:text-primary transition-all flex items-center gap-3"
            >
              Read More
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
