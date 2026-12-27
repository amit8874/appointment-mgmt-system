import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Calendar, Loader2, Quote, User } from 'lucide-react';
import CompanyLayout from './CompanyLayout';
import { blogApi } from '../services/api';

export default function BlogDetail() {
  const { slug } = useParams();
  const [blog, setBlog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    blogApi
      .getStoryBySlug(slug)
      .then((res) => {
        if (!active) return;
        if (res?.blog) {
          setBlog(res.blog);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <CompanyLayout
      title={blog?.category || 'Oviaan Story'}
      subtitle={blog?.title || 'Practitioner insights and real clinic experiences'}
    >
      <div className="max-w-3xl mx-auto">
        <Link
          to="/blog"
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600 hover:underline mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to all stories</span>
        </Link>

        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2.5 text-slate-500 bg-white rounded-3xl border border-slate-100">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span className="text-sm font-semibold">Loading story...</span>
          </div>
        ) : notFound || !blog ? (
          <div className="py-16 px-8 text-center bg-white rounded-3xl border border-slate-200 space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Story Not Found</h2>
            <p className="text-sm text-slate-500">
              This blog post may have been unpublished or moved.
            </p>
            <Link
              to="/blog"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
            >
              Browse All Blogs
            </Link>
          </div>
        ) : (
          <article className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-6 sm:p-10 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-6">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                    {blog.image ? (
                      <img
                        src={blog.image}
                        alt={blog.authorName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-7 h-7 text-slate-400" />
                    )}
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {blog.authorName}
                    </p>
                    {blog.authorRole && (
                      <p className="text-xs font-medium text-slate-500">
                        {blog.authorRole}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400 font-semibold flex items-center gap-1.5 mt-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{formatDate(blog.publishedAt || blog.createdAt)}</span>
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                  {blog.category || 'Doctor Story'}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 leading-tight">
                {blog.title}
              </h1>

              {blog.quote && (
                <div className="p-5 rounded-2xl bg-slate-50 border-l-4 border-blue-600 flex gap-3">
                  <Quote className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <p className="text-base font-semibold text-slate-800 italic leading-relaxed">
                    &ldquo;{blog.quote}&rdquo;
                  </p>
                </div>
              )}

              <div className="space-y-4 text-slate-700 text-sm sm:text-base leading-relaxed">
                {String(blog.content || '')
                  .split(/\n{2,}|\n/)
                  .map((para) => para.trim())
                  .filter(Boolean)
                  .map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
              </div>
            </div>
          </article>
        )}
      </div>
    </CompanyLayout>
  );
}
