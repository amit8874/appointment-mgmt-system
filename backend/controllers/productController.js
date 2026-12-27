import Product from '../models/Product.js';
import { moveToTrash } from '../utils/trashHelper.js';

// Get all products for an organization
export const getProducts = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId;
    if (!orgId) {
      return res.status(400).json({ message: 'Organization context is required' });
    }
    const products = await Product.find({ organizationId: orgId }).sort({ name: 1 });
    res.json(products);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get product by barcode (Fast lookup for POS)
export const getProductByBarcode = async (req, res) => {
  try {
    const { barcode } = req.params;
    const product = await Product.findOne({ 
      organizationId: req.tenantId, 
      barcode: barcode 
    });

    if (!product) {
      return res.status(404).json({ message: 'Product not found with this barcode' });
    }

    res.json(product);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Create a new product
export const createProduct = async (req, res) => {
  try {
    const { name, barcode, price, tax, stock, category, description, sku, manufacturer } = req.body;
    const numericPrice = Number(price);
    const numericTax = Number(tax || 0);
    const numericStock = Number(stock || 0);

    if (!name || !category || !Number.isFinite(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ message: 'Product name, category, and non-negative price are required' });
    }
    if (!Number.isFinite(numericTax) || numericTax < 0 || !Number.isFinite(numericStock) || numericStock < 0) {
      return res.status(400).json({ message: 'Tax and stock must be non-negative numbers' });
    }

    // Auto-generate barcode if not provided (Code128 style: CLINIC-XXXX)
    let finalBarcode = barcode;
    if (!finalBarcode) {
      const count = await Product.countDocuments({ organizationId: req.tenantId });
      finalBarcode = `CLINIC-${String(count + 1).padStart(6, '0')}`;
    }

    const newProduct = new Product({
      organizationId: req.tenantId,
      name: String(name).trim(),
      barcode: finalBarcode,
      price: numericPrice,
      tax: numericTax,
      stock: numericStock,
      category: String(category).trim(),
      description,
      sku,
      manufacturer
    });

    await newProduct.save();
    res.status(201).json(newProduct);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Barcode or SKU already exists' });
    }
    res.status(400).json({ message: error.message });
  }
};

// Update product (allowlisted fields with non-negative numeric checks)
export const updateProduct = async (req, res) => {
  try {
    const allowedFields = {};
    const { name, barcode, price, tax, stock, category, description, sku, manufacturer } = req.body;
    if (name !== undefined) allowedFields.name = String(name).trim();
    if (barcode !== undefined) allowedFields.barcode = String(barcode).trim();
    if (category !== undefined) allowedFields.category = String(category).trim();
    if (description !== undefined) allowedFields.description = description;
    if (sku !== undefined) allowedFields.sku = sku;
    if (manufacturer !== undefined) allowedFields.manufacturer = manufacturer;
    if (price !== undefined) {
      const p = Number(price);
      if (!Number.isFinite(p) || p < 0) return res.status(400).json({ message: 'Price must be non-negative' });
      allowedFields.price = p;
    }
    if (tax !== undefined) {
      const t = Number(tax);
      if (!Number.isFinite(t) || t < 0) return res.status(400).json({ message: 'Tax must be non-negative' });
      allowedFields.tax = t;
    }
    if (stock !== undefined) {
      const s = Number(stock);
      if (!Number.isFinite(s) || s < 0) return res.status(400).json({ message: 'Stock must be non-negative' });
      allowedFields.stock = s;
    }

    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.tenantId },
      { $set: allowedFields },
      { new: true }
    );

    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json(product);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Delete product
export const deleteProduct = async (req, res) => {
  try {
    const product = await Product.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    await moveToTrash({
      req,
      organizationId: product.organizationId || req.tenantId,
      category: 'Pharmacy',
      itemType: 'Product',
      title: product.name || 'Product',
      subtitle: [product.category, product.price !== undefined ? `₹${product.price}` : ''].filter(Boolean).join(' • '),
      location: 'Pharmacy Products',
      modelName: 'Product',
      doc: product,
    });
    res.json({ message: 'Product deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
