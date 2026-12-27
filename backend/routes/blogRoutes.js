import express from 'express';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth.js';
import {
  getPublicBlogs,
  getPublicBlogBySlug,
  getAllBlogsAdmin,
  createBlog,
  updateBlog,
  deleteBlog,
} from '../controllers/blogController.js';

const router = express.Router();

// Public blog reading routes (never return private user/org data)
router.get('/', getPublicBlogs);
router.get('/story/:slug', getPublicBlogBySlug);

// SuperAdmin-only blog management routes
router.get('/admin/all', authenticateToken, requireSuperAdmin, getAllBlogsAdmin);
router.post('/admin', authenticateToken, requireSuperAdmin, createBlog);
router.put('/admin/:id', authenticateToken, requireSuperAdmin, updateBlog);
router.delete('/admin/:id', authenticateToken, requireSuperAdmin, deleteBlog);

export default router;
