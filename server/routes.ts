import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth } from "./auth";
import multer from "multer";
import path from "path";
import fs from "fs";

import { registerObjectStorageRoutes } from "./replit_integrations/object_storage/routes";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // registerObjectStorageRoutes(app);
  setupAuth(app);
  
  app.post("/api/uploads/request-url", async (req, res) => {
    try {
      const objectStorageService = new (await import("./replit_integrations/object_storage/objectStorage")).ObjectStorageService();
      const { name, size, contentType } = req.body;
      const objectKey = `public/${Date.now()}-${name}`;
      const uploadURL = await objectStorageService.getObjectEntityUploadURL(objectKey);
      res.json({
        uploadURL,
        objectPath: `/${objectKey}`,
        metadata: { name, size, contentType },
      });
    } catch (error) {
      res.status(500).json({ error: "Failed to generate upload URL" });
    }
  });

  app.use("/objects-cdn", async (req, res) => {
    try {
      const { ObjectStorageService } = await import("./replit_integrations/object_storage/objectStorage");
      const objectStorageService = new ObjectStorageService();
      
      // Extract the relative path from the request URL
      const objectPath = req.path.replace(/^\//, "");
      
      if (!objectPath) {
        return res.status(400).json({ error: "Object path is required" });
      }

      const objectFile = await objectStorageService.getObjectEntityFile(objectPath);
      if (!objectFile) return res.status(404).json({ error: "Object not found" });
      await objectStorageService.downloadObject(objectFile, res);
    } catch (error) {
      console.error("CDN Error:", error);
      res.status(404).json({ error: "Object not found" });
    }
  });

  // Setup upload directory
  const uploadDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const storage_multer = multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, uniqueSuffix + path.extname(file.originalname));
    },
  });

  const upload = multer({ 
    storage: storage_multer,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
  });

  app.post("/api/upload", async (req, res) => {
    try {
      const objectStorageService = new (await import("./replit_integrations/object_storage/objectStorage")).ObjectStorageService();
      
      // We expect the frontend to have already requested a URL and uploaded the file
      // This endpoint now just confirms or handles any needed server-side logic
      // But for a simple direct upload from server if needed:
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);

      res.json({ url: `/objects-storage${objectPath}`, objectPath });
    } catch (err) {
      console.error("Upload error:", err);
      res.status(500).json({ message: "Internal server error during upload" });
    }
  });
  // Auth routes already registered via setupAuth(app)
  
  app.get("/api/users", async (req, res) => {
    if (!req.isAuthenticated()) return res.sendStatus(401);
    const users = await storage.getUsers();
    res.json(users);
  });

  // Products
  app.get(api.products.list.path, async (req, res) => {
    const products = await storage.getProducts();
    res.json(products);
  });

  app.post(api.products.create.path, async (req, res) => {
    try {
      const input = api.products.create.input.parse(req.body);
      const product = await storage.createProduct(input);
      res.status(201).json(product);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.patch(api.products.update.path, async (req, res) => {
    try {
      const id = parseInt(req.params.id as string);
      const input = api.products.update.input.parse(req.body);
      const product = await storage.updateProduct(id, input);
      res.json(product);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.delete(api.products.delete.path, async (req, res) => {
    try {
      const id = parseInt(req.params.id as string);
      await storage.deleteProduct(id);
      res.status(204).end();
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get(api.products.get.path, async (req, res) => {
    try {
      const id = parseInt(req.params.id as string);
      const product = await storage.getProduct(id);
      if (!product) return res.status(404).json({ message: "Produto não encontrado" });
      res.json(product);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Checkouts
  app.get(api.checkouts.list.path, async (req, res) => {
    const checkoutsList = await storage.getCheckouts();
    res.json(checkoutsList);
  });

  app.get("/api/checkouts/public/:slug", async (req, res) => {
    try {
      const checkout = await storage.getCheckoutBySlug(req.params.slug);
      if (!checkout) return res.status(404).json({ message: "Checkout não encontrado" });
      
      const product = await storage.getProduct(checkout.productId);
      if (!product) return res.status(404).json({ message: "Produto não encontrado" });

      await storage.incrementCheckoutViews(checkout.id);
      
      res.json({ checkout, product });
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post(api.checkouts.create.path, async (req, res) => {
    try {
      const input = api.checkouts.create.input.parse(req.body);
      
      // Get the current domain
      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.headers.host;
      const baseUrl = `${protocol}://${host}`;
      
      // Auto-generate public URL based on slug
      const publicUrl = `${baseUrl}/checkout/${input.slug}`;
      
      const checkout = await storage.createCheckout({
        ...input,
        publicUrl
      });
      res.status(201).json(checkout);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      } else {
        console.error("Create checkout error:", err);
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  app.get(api.checkouts.get.path, async (req, res) => {
    try {
      const id = parseInt(req.params.id as string);
      const checkout = await storage.getCheckout(id);
      if (!checkout) return res.status(404).json({ message: "Checkout não encontrado" });
      res.json(checkout);
    } catch (err) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.patch(api.checkouts.update.path, async (req, res) => {
    try {
      const id = parseInt(req.params.id as string);
      const input = api.checkouts.update.input.parse(req.body);
      const checkout = await storage.updateCheckout(id, input);
      res.json(checkout);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // Settings
  app.get(api.settings.get.path, async (req, res) => {
    const settings = await storage.getSettings();
    if (!settings) {
      // Return empty default settings if none exist
      return res.json({ environment: 'sandbox' });
    }
    res.json(settings);
  });

  app.post(api.settings.update.path, async (req, res) => {
    try {
      const input = api.settings.update.input.parse(req.body);
      const settings = await storage.updateSettings(input);
      res.json(settings);
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      } else {
        res.status(500).json({ message: "Internal server error" });
      }
    }
  });

  // Stats
  app.get(api.stats.get.path, async (req, res) => {
    const period = req.query.period as string;
    const productId = req.query.productId as string;
    const stats = await storage.getDashboardStats(period, productId);
    res.json(stats);
  });

  // PayPal API Integration
  app.post("/api/paypal/create-order", async (req, res) => {
    try {
      const { checkoutId, productId } = req.body;
      const product = await storage.getProduct(productId);
      if (!product) return res.status(404).json({ message: "Produto não encontrado" });

      const settings = await storage.getSettings();
      if (!settings?.paypalClientId || !settings?.paypalClientSecret) {
        return res.status(500).json({ message: "PayPal não configurado" });
      }

      const mockOrderId = `PAYPAL-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;
      
      await storage.createSale({
        checkoutId,
        productId,
        amount: product.price,
        status: "pending",
        paypalOrderId: mockOrderId
      } as any);

      res.json({ id: mockOrderId });
    } catch (err) {
      console.error("PayPal Create Order Error:", err);
      res.status(500).json({ message: "Erro ao criar pedido PayPal" });
    }
  });

  app.post("/api/paypal/capture-order/:orderId", async (req, res) => {
    try {
      const { orderId } = req.params;
      const sale = await storage.getSaleByPaypalOrderId(orderId);
      if (sale) {
        await storage.updateSaleStatus(sale.id, "paid");
      }
      res.json({ status: "COMPLETED" });
    } catch (err) {
      console.error("PayPal Capture Order Error:", err);
      res.status(500).json({ message: "Erro ao capturar pedido PayPal" });
    }
  });

  // Seed Data
  await seedDatabase();

  return httpServer;
}

async function seedDatabase() {
  const settings = await storage.getSettings();
  
  if (!settings) {
    // Seed basic settings
    await storage.updateSettings({
      environment: 'production',
      paypalClientId: '',
      paypalClientSecret: '',
    });

    console.log('Database seeded with default settings');
  }
}
