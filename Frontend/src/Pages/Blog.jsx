import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import CompanyLayout from './CompanyLayout';
import { motion } from 'framer-motion';
import { Calendar, ArrowRight, Loader2, Image as ImageIcon } from 'lucide-react';
import { blogApi } from '../services/api';
import { isNativePlatform } from '../utils/mobileExport';

const Blog = () => {
  const navigate = useNavigate();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    blogApi
      .getPublic()
      .then((res) => {
        if (active && Array.isArray(res?.blogs)) {
          setPosts(res.blogs);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <CompanyLayout
      title="Oviaan Blog"
      subtitle="Latest insights, clinic success stories, and expert perspectives on healthcare and technology."
    >
      {loading ? (
        <div className="py-20 flex items-center justify-center gap-2.5 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span className="text-sm font-semibold">Loading stories...</span>
        </div>
      ) : posts.length === 0 ? (
        <div className="py-16 text-center bg-white rounded-3xl border border-slate-100 shadow-xs">
          <p className="text-base font-semibold text-slate-600">
            New practitioner stories and articles are coming soon.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {posts.map((post) => {
            const shortAuthor =
              String(post.authorName || 'Doctor')
                .replace(/^Dr\.?\s*/i, '')
                .split(/\s+/)[0] || 'Doctor';
            const linkLabel =
              post.readMoreLabel || `Read ${shortAuthor}'s story`;

            return (
              <motion.a
                key={post._id || post.slug}
                href={`/blog/${post.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (isNativePlatform()) {
                    e.preventDefault();
                    navigate(`/blog/${post.slug}`);
                  }
                }}
                whileHover={{ y: -6 }}
                className="group bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <span className="inline-block text-[10px] font-black text-blue-600 uppercase tracking-widest">
                      {post.category || 'Doctor Story'}
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900 leading-snug group-hover:text-blue-600 transition-colors line-clamp-2">
                      {post.title}
                    </h3>
                    {post.quote && (
                      <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                        &ldquo;{post.quote}&rdquo;
                      </p>
                    )}
                  </div>

                  {/* Circular Image Portrait matching the Story Box design */}
                  <div className="w-20 h-20 rounded-full overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
                    {post.image ? (
                      <img
                        src={post.image}
                        alt={post.authorName || post.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-300" />
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-5 mt-5 border-t border-slate-100 gap-2">
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 font-bold uppercase tracking-wider truncate">
                    <Calendar size={12} className="shrink-0" />
                    <span>{formatDate(post.publishedAt || post.createdAt)}</span>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs text-blue-600 font-bold group-hover:gap-2 transition-all shrink-0">
                    <span>{linkLabel}</span>
                    <ArrowRight size={14} />
                  </div>
                </div>
              </motion.a>
            );
          })}
        </div>
      )}

      {/* Newsletter Subscription */}
      <div className="mt-24 max-w-4xl mx-auto bg-slate-900 rounded-[3rem] p-12 text-center space-y-8 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full bg-blue-600/10 pointer-events-none" />
        <h2 className="text-3xl font-black text-white tracking-tight relative z-10">
          Subscribe for Healthcare Insights
        </h2>
        <p className="text-slate-400 font-medium relative z-10">
          Join 10,000+ professionals receiving our weekly newsletter.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 max-w-md mx-auto relative z-10">
          <input
            type="email"
            placeholder="Enter your email"
            className="flex-1 px-6 py-4 bg-white/10 border border-white/20 rounded-2xl text-white outline-none focus:border-blue-500 transition-colors font-bold"
          />
          <button
            type="button"
            className="px-8 py-4 bg-blue-600 text-white font-black rounded-2xl hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
          >
            Subscribe
          </button>
        </div>
      </div>
    </CompanyLayout>
  );
};

export default Blog;
