import React, { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  ExternalLink,
  Upload,
  Loader2,
  X,
  Check,
  Sparkles,
  Image as ImageIcon,
  Share2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { blogApi, commonApi } from '../../services/api';

const CATEGORY_OPTIONS = [
  'Doctor Story',
  'Clinic Success Story',
  'Healthcare Technology',
  'Patient Care',
  'Practice Growth',
  'Security & Privacy',
];

const EMPTY_FORM = {
  title: '',
  authorName: '',
  authorRole: '',
  category: 'Doctor Story',
  quote: '',
  readMoreLabel: '',
  image: '',
  content: '',
  showInGetStarted: true,
  isPublished: true,
};

export default function SuperAdminBlogs() {
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const loadBlogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await blogApi.getAllAdmin();
      setBlogs(Array.isArray(res?.blogs) ? res.blogs : []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load blogs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBlogs();
  }, [loadBlogs]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (blog) => {
    setEditingId(blog._id);
    setForm({
      title: blog.title || '',
      authorName: blog.authorName || '',
      authorRole: blog.authorRole || '',
      category: blog.category || 'Doctor Story',
      quote: blog.quote || '',
      readMoreLabel: blog.readMoreLabel || '',
      image: blog.image || '',
      content: blog.content || '',
      showInGetStarted: blog.showInGetStarted !== false,
      isPublished: blog.isPublished !== false,
    });
    setModalOpen(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be smaller than 5MB');
      return;
    }
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const uploadRes = await commonApi.uploadImage(fd);
      if (uploadRes?.imageUrl) {
        setForm((prev) => ({ ...prev, image: uploadRes.imageUrl }));
        toast.success('Photo uploaded!');
      } else {
        toast.error('Image upload did not return URL');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to upload photo');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.authorName.trim() || !form.content.trim()) {
      toast.error('Please fill in Title, Author Name, and Full Story.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await blogApi.update(editingId, form);
        toast.success('Blog story updated & synced!');
      } else {
        await blogApi.create(form);
        toast.success(
          form.isPublished
            ? 'Blog published to Get Started & Public Blogs!'
            : 'Blog draft saved!'
        );
      }
      setModalOpen(false);
      await loadBlogs();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save blog');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleField = async (blog, field) => {
    try {
      await blogApi.update(blog._id, { [field]: !blog[field] });
      setBlogs((prev) =>
        prev.map((item) =>
          item._id === blog._id ? { ...item, [field]: !item[field] } : item
        )
      );
      toast.success('Blog visibility updated');
    } catch {
      toast.error('Could not update blog status');
    }
  };

  const handleDelete = async (blog) => {
    if (!window.confirm(`Delete "${blog.title}" permanently?`)) return;
    try {
      await blogApi.delete(blog._id);
      setBlogs((prev) => prev.filter((item) => item._id !== blog._id));
      toast.success('Blog deleted');
    } catch {
      toast.error('Failed to delete blog');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Blogs & Practitioner Stories
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Publish stories shared across the Public Blog and every organization&apos;s Get Started page
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Write New Blog</span>
        </button>
      </div>

      {/* Blog Cards List */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-slate-500 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">Loading stories...</span>
        </div>
      ) : blogs.length === 0 ? (
        <div className="py-16 px-6 text-center bg-white rounded-2xl border border-dashed border-slate-300 space-y-3">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No blog posts yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Create your first doctor or clinic story to automatically display it on the public Blog and organization Get Started pages.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Blog</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {blogs.map((blog) => (
            <div
              key={blog._id}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between gap-4 hover:border-indigo-200 transition-all"
            >
              {/* Card Top matching Get Started visual preview */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase tracking-wider">
                      {blog.category || 'Doctor Story'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        blog.isPublished
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {blog.isPublished ? 'Published (Public + Orgs)' : 'Draft'}
                    </span>
                    {blog.showInGetStarted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-bold">
                        <Sparkles className="w-2.5 h-2.5" />
                        Get Started
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 line-clamp-2">
                    {blog.title}
                  </h3>

                  <p className="text-sm text-slate-700 italic line-clamp-3">
                    &ldquo;{blog.quote || blog.content}&rdquo;
                  </p>

                  <p className="text-xs font-semibold text-slate-500">
                    — {blog.authorName}
                    {blog.authorRole ? ` • ${blog.authorRole}` : ''}
                  </p>
                </div>

                {/* Circular Image matching Screenshot */}
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
                  {blog.image ? (
                    <img
                      src={blog.image}
                      alt={blog.authorName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-7 h-7 text-slate-300" />
                  )}
                </div>
              </div>

              {/* Actions Footer */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <a
                  href={`/blog/${blog.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{blog.readMoreLabel || `Read ${blog.authorName}'s story`}</span>
                </a>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleField(blog, 'showInGetStarted')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      blog.showInGetStarted
                        ? 'bg-purple-50 border-purple-200 text-purple-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                    title="Toggle visibility on every clinic's Get Started page"
                  >
                    {blog.showInGetStarted ? 'On Get Started' : 'Hidden on Get Started'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleField(blog, 'isPublished')}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    title={blog.isPublished ? 'Unpublish' : 'Publish'}
                  >
                    {blog.isPublished ? (
                      <Eye className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(blog)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                    title="Edit story"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(blog)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete story"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Write / Edit Blog Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            className="w-[96vw] max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Share2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingId ? 'Edit Blog & Story' : 'Write & Share New Blog'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Shared posts appear on both the Public Blog and every clinic&apos;s Get Started page
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Blog Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. How Dr. Trina Streamlined Her Practice with Oviaan"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Doctor / Author Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.authorName}
                    onChange={(e) => setForm((p) => ({ ...p, authorName: e.target.value }))}
                    placeholder="e.g. Dr. Trina"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Role / Specialty
                  </label>
                  <input
                    type="text"
                    value={form.authorRole}
                    onChange={(e) => setForm((p) => ({ ...p, authorRole: e.target.value }))}
                    placeholder="e.g. Dental Surgeon"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:border-indigo-500"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Link Button Text
                  </label>
                  <input
                    type="text"
                    value={form.readMoreLabel}
                    onChange={(e) => setForm((p) => ({ ...p, readMoreLabel: e.target.value }))}
                    placeholder="e.g. Read Trina's story"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Photo Upload + Preview */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Doctor / Story Photo (shown as circular portrait on Get Started & cover on Blog)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-16 h-16 rounded-full overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                    {form.image ? (
                      <img src={form.image} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-300" />
                    )}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer">
                    {uploadingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingImage ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImage}
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={form.image}
                    onChange={(e) => setForm((p) => ({ ...p, image: e.target.value }))}
                    placeholder="Or paste image URL..."
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-700 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Short Quote / Highlight (shown inside the Get Started card)
                </label>
                <textarea
                  rows={2}
                  value={form.quote}
                  onChange={(e) => setForm((p) => ({ ...p, quote: e.target.value }))}
                  placeholder={`“Once I learned about Oviaan, it felt like my future self's life became effortless...”`}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Full Story Content *
                </label>
                <textarea
                  rows={6}
                  required
                  value={form.content}
                  onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Write the full blog / doctor story here..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isPublished}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, isPublished: e.target.checked }))
                    }
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>Publish &amp; Share to Public Blog</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.showInGetStarted}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, showInGetStarted: e.target.checked }))
                    }
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>Show on Organizations&apos; Get Started Page</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-60 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {saving
                      ? 'Saving...'
                      : editingId
                      ? 'Save Changes'
                      : 'Publish & Share'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
