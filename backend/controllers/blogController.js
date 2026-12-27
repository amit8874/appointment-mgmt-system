import mongoose from 'mongoose';
import Blog from '../models/Blog.js';
import Counter from '../models/Counter.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';

const PUBLIC_BLOG_FIELDS =
  '_id title slug quote content authorName authorRole category readMoreLabel image showInGetStarted publishedAt createdAt';

const STARTER_STORIES = [
  {
    title: 'How Dr. Trina Transformed Her Daily Clinic Workflow with Oviaan',
    slug: 'dr-trina-story',
    quote:
      "Once I learned about Oviaan, it felt like my future self's life became calm, organized, and completely stress-free.",
    content: [
      'Before moving to Oviaan, managing patient appointments, dental charts, prescriptions, and clinic billing across disconnected tools took hours out of every evening.',
      'After switching our practice onto Oviaan, patient check-ins, follow-up reminders, color-coded chair schedules, and digital prescriptions all came together into one fast workspace.',
      'Our reception team and doctors stay perfectly aligned throughout the day—leaving us far more quality time to focus directly on patient care.',
    ].join('\n\n'),
    authorName: 'Dr. Trina',
    authorRole: 'Lead Dental Surgeon',
    category: 'Doctor Story',
    readMoreLabel: "Read Trina's story",
    image:
      'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=400&q=80',
    showInGetStarted: true,
    isPublished: true,
  },
  {
    title: 'Unified Dental Charting & Faster Patient Checkout at Care Dental Studio',
    slug: 'dr-aarav-mehta-story',
    quote:
      'With digital dental charts, instant quotations, and color-coded appointments, we save over two hours every single day.',
    content: [
      'As our clinic expanded to multiple doctors and treatment chairs, tracking treatment plans, lab cases, and follow-up visits manually became increasingly difficult.',
      'Oviaan gave our entire staff role-based clarity—receptionists track waiting patients and billing seamlessly while doctors jump straight into tooth charting and clinical notes.',
      'Patients immediately notice the smooth, professional experience from their online booking all the way to digital checkout.',
    ].join('\n\n'),
    authorName: 'Dr. Aarav Mehta',
    authorRole: 'Cosmetic & Implant Specialist',
    category: 'Clinic Success Story',
    readMoreLabel: "Read Aarav's story",
    image:
      'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=400&q=80',
    showInGetStarted: true,
    isPublished: true,
  },
];

const ensureStarterBlogs = async () => {
  try {
    const marker = await Counter.findOneAndUpdate(
      { name: 'starter_blogs_seeded_v1' },
      { $setOnInsert: { value: 1 } },
      { upsert: true, new: false }
    );
    if (!marker) {
      const existingCount = await Blog.countDocuments();
      if (existingCount === 0) {
        await Blog.insertMany(STARTER_STORIES);
      }
    }
  } catch (err) {
    console.error('[BlogController] Failed seeding starter blogs:', err.message);
  }
};

const toSlug = (text = '') =>
  String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '') || `story-${Date.now()}`;

const buildUniqueSlug = async (baseText, excludeId = null) => {
  const base = toSlug(baseText);
  let candidate = base;
  let counter = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const conflict = await Blog.findOne({
      slug: candidate,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select('_id');
    if (!conflict) return candidate;
    candidate = `${base}-${counter++}`;
  }
};

const serializePublicBlog = async (doc) => {
  const obj = doc?.toObject ? doc.toObject() : { ...doc };
  let resolvedImage = obj.image || '';
  if (resolvedImage) {
    try {
      resolvedImage = (await resolveS3UrlIfNeeded(resolvedImage, 604800)) || resolvedImage;
    } catch {
      // Keep original URL if resolver fails
    }
  }
  return {
    _id: obj._id,
    title: obj.title,
    slug: obj.slug,
    quote: obj.quote || '',
    content: obj.content || '',
    authorName: obj.authorName || 'Oviaan Doctor',
    authorRole: obj.authorRole || '',
    category: obj.category || 'Doctor Story',
    readMoreLabel: obj.readMoreLabel || '',
    image: resolvedImage,
    showInGetStarted: Boolean(obj.showInGetStarted),
    isPublished: Boolean(obj.isPublished),
    publishedAt: obj.publishedAt || obj.createdAt,
    createdAt: obj.createdAt,
  };
};

// Public: GET /api/blogs (and /api/blogs?getStarted=true)
export const getPublicBlogs = async (req, res) => {
  try {
    await ensureStarterBlogs();

    const filter = { isPublished: true };
    if (String(req.query.getStarted || '').toLowerCase() === 'true') {
      filter.showInGetStarted = true;
    }

    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30));

    const docs = await Blog.find(filter)
      .select(PUBLIC_BLOG_FIELDS)
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(limit);

    const blogs = await Promise.all(docs.map(serializePublicBlog));
    res.json({ blogs });
  } catch (error) {
    console.error('[BlogController] getPublicBlogs error:', error);
    res.status(500).json({ message: 'Failed to load blog stories' });
  }
};

// Public: GET /api/blogs/story/:slug
export const getPublicBlogBySlug = async (req, res) => {
  try {
    await ensureStarterBlogs();
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    if (!rawSlug) {
      return res.status(400).json({ message: 'Blog identifier is required' });
    }

    const query = mongoose.Types.ObjectId.isValid(rawSlug)
      ? { isPublished: true, $or: [{ slug: rawSlug }, { _id: rawSlug }] }
      : { isPublished: true, slug: rawSlug };

    const doc = await Blog.findOne(query).select(PUBLIC_BLOG_FIELDS);
    if (!doc) {
      return res.status(404).json({ message: 'Story not found' });
    }

    const blog = await serializePublicBlog(doc);
    res.json({ blog });
  } catch (error) {
    console.error('[BlogController] getPublicBlogBySlug error:', error);
    res.status(500).json({ message: 'Failed to load story' });
  }
};

// SuperAdmin Only: GET /api/blogs/admin/all
export const getAllBlogsAdmin = async (req, res) => {
  try {
    await ensureStarterBlogs();
    const docs = await Blog.find({})
      .select(PUBLIC_BLOG_FIELDS)
      .sort({ publishedAt: -1, createdAt: -1 });
    const blogs = await Promise.all(docs.map(serializePublicBlog));
    res.json({ blogs });
  } catch (error) {
    console.error('[BlogController] getAllBlogsAdmin error:', error);
    res.status(500).json({ message: 'Failed to load blogs' });
  }
};

// SuperAdmin Only: POST /api/blogs/admin
export const createBlog = async (req, res) => {
  try {
    const {
      title,
      quote,
      content,
      authorName,
      authorRole,
      category,
      readMoreLabel,
      image,
      showInGetStarted = true,
      isPublished = true,
    } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'Blog title is required' });
    }
    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Story content is required' });
    }
    if (!authorName || !String(authorName).trim()) {
      return res.status(400).json({ message: 'Author / Doctor name is required' });
    }

    const cleanAuthor = String(authorName).trim();
    const shortAuthor = cleanAuthor.replace(/^Dr\.?\s*/i, '').split(/\s+/)[0] || cleanAuthor;
    const defaultLinkLabel = `Read ${shortAuthor}'s story`;

    const slug = await buildUniqueSlug(title);
    const created = await Blog.create({
      title: String(title).trim(),
      slug,
      quote: String(quote || '').trim() || String(content).trim().slice(0, 140),
      content: String(content).trim(),
      authorName: cleanAuthor,
      authorRole: String(authorRole || 'Dental & Clinic Practitioner').trim(),
      category: String(category || 'Doctor Story').trim(),
      readMoreLabel: String(readMoreLabel || '').trim() || defaultLinkLabel,
      image: String(image || '').trim(),
      showInGetStarted: showInGetStarted !== false,
      isPublished: isPublished !== false,
      publishedAt: new Date(),
    });

    const blog = await serializePublicBlog(created);
    res.status(201).json({ success: true, blog });
  } catch (error) {
    console.error('[BlogController] createBlog error:', error);
    res.status(500).json({ message: 'Failed to create blog post' });
  }
};

// SuperAdmin Only: PUT /api/blogs/admin/:id
export const updateBlog = async (req, res) => {
  try {
    const existing = await Blog.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: 'Blog post not found' });
    }

    const {
      title,
      quote,
      content,
      authorName,
      authorRole,
      category,
      readMoreLabel,
      image,
      showInGetStarted,
      isPublished,
    } = req.body || {};

    if (title !== undefined && String(title).trim()) {
      existing.title = String(title).trim();
    }
    if (quote !== undefined) existing.quote = String(quote).trim();
    if (content !== undefined && String(content).trim()) {
      existing.content = String(content).trim();
    }
    if (authorName !== undefined && String(authorName).trim()) {
      existing.authorName = String(authorName).trim();
    }
    if (authorRole !== undefined) existing.authorRole = String(authorRole).trim();
    if (category !== undefined) existing.category = String(category).trim();
    if (readMoreLabel !== undefined) existing.readMoreLabel = String(readMoreLabel).trim();
    if (image !== undefined) existing.image = String(image).trim();
    if (showInGetStarted !== undefined) existing.showInGetStarted = Boolean(showInGetStarted);
    if (isPublished !== undefined) {
      const wasUnpublished = !existing.isPublished;
      existing.isPublished = Boolean(isPublished);
      if (wasUnpublished && existing.isPublished) {
        existing.publishedAt = new Date();
      }
    }

    await existing.save();
    const blog = await serializePublicBlog(existing);
    res.json({ success: true, blog });
  } catch (error) {
    console.error('[BlogController] updateBlog error:', error);
    res.status(500).json({ message: 'Failed to update blog post' });
  }
};

// SuperAdmin Only: DELETE /api/blogs/admin/:id
export const deleteBlog = async (req, res) => {
  try {
    const deleted = await Blog.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Blog post not found' });
    }
    res.json({ success: true, message: 'Blog deleted successfully' });
  } catch (error) {
    console.error('[BlogController] deleteBlog error:', error);
    res.status(500).json({ message: 'Failed to delete blog post' });
  }
};
