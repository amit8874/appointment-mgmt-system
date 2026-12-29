import "./config/loadEnv.js";
import express from "express";
import mongoose from "mongoose";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import { uploadToS3 } from "./utils/uploadToS3.js";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import connectDB from "./config/db.js";
import User from "./models/User.js";
import Session from "./models/Session.js";
import Organization from "./models/Organization.js";
import Patient from "./models/PaitentEditProfile.js";
import Pharmacy from "./models/Pharmacy.js";
import { authenticateToken, requireSuperAdmin } from "./middleware/auth.js";
import { getJwtSecret } from "./utils/jwtConfig.js";
import {
  securityHeaders,
  sanitizeMongoOperators,
  validateSafeImageOrPdfBuffer,
  isExactLocalhostOrigin,
} from "./utils/securityHelpers.js";
import userRoutes from "./routes/userRoutes.js";
import patientRoutes from "./routes/patientRoutes.js";
import appointmentRoutes from "./routes/appointmentRoutes.js";
import doctorRoutes from "./routes/doctorRoutes.js";
import receptionistRoutes from "./routes/receptionistRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import billingRoutes from "./routes/billingRoutes.js";
import organizationRoutes from "./routes/organizationRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import superAdminRoutes from "./routes/superAdminRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import chatbotRoutes from "./routes/chatbotRoutes.js";
import medicalRecordRoutes from "./routes/medicalRecordRoutes.js";
import serviceRequestRoutes from "./routes/serviceRequestRoutes.js";
import pharmacyRoutes from "./routes/pharmacyRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import templateRoutes from "./routes/templateRoutes.js";
import specializationRoutes from "./routes/specializationRoutes.js";
import councilRoutes from "./routes/councilRoutes.js";
import practiceRoutes from "./routes/practiceRoutes.js";
import messageRoutes from "./routes/messageRoutes.js";
import whatsappRoutes from "./routes/whatsappRoutes.js";
import webhookRoutes from "./routes/webhook.js";
import contactRoutes from "./routes/contactRoutes.js";
import blogRoutes from "./routes/blogRoutes.js";
import whatsappCreditRoutes from "./routes/whatsappCredits.js";
import medicineRoutes from "./routes/medicineRoutes.js";
import emailRoutes from "./routes/emailRoutes.js";
import complaintRoutes from "./routes/complaintRoutes.js";
import diagnosisRoutes from "./routes/diagnosisRoutes.js";
import investigationRoutes from "./routes/investigationRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import prescriptionTemplateRoutes from "./routes/prescriptionTemplateRoutes.js";
import clinicPrescriptionRoutes from "./routes/clinicPrescriptionRoutes.js";
import devRoutes from "./routes/devRoutes.js";
import patientProgressImageRoutes from "./routes/patientProgressImageRoutes.js";
import patientProgressComparisonRoutes from "./routes/patientProgressComparisonRoutes.js";
import translationRoutes from "./routes/translationRoutes.js";
import clinicalNoteRoutes from "./routes/clinicalNoteRoutes.js";
import patientNoteRoutes from "./routes/patientNoteRoutes.js";
import progressNoteRoutes from "./routes/progressNoteRoutes.js";
import prescriptionContentTemplateRoutes from "./routes/prescriptionContentTemplateRoutes.js";
import { seedGlobalComplaints } from "./controllers/complaintController.js";
import { seedDiagnosisMaster } from "./controllers/diagnosisController.js";
import { seedMedicineMaster } from "./controllers/medicineController.js";
import { seedInvestigationMaster } from "./controllers/investigationController.js";
import { seedClinicMedicinesAndProducts } from "./utils/seedClinicMedicines.js";
import internalPharmacyRoutes from "./routes/internalPharmacyRoutes.js";
import followUpReminderRoutes from "./routes/followUpReminderRoutes.js";
import dentistRoutes from "./routes/dentistRoutes.js";
import dermatologyRoutes from "./routes/dermatologyRoutes.js";
import { detectTenant } from "./middleware/tenant.js";
import expenseRoutes from "./routes/expenseRoutes.js";
import consultationVisitRoutes from "./routes/consultationVisitRoutes.js";
import dentalLabRoutes from "./routes/dentalLabRoutes.js";
import { registerOviaanVoiceSocket } from "./socket/oviaanVoiceSocket.js";
import { clinicActivityMiddleware } from "./utils/clinicActivityNotifier.js";
import seoRoutes, { injectSeoMeta } from "./routes/seoRoutes.js";
import communityRoutes from "./routes/communityRoutes.js";
import oviaanAiRoutes from "./routes/oviaanAiRoutes.js";
import googleCalendarRoutes from "./routes/googleCalendarRoutes.js";
import calendarTaskRoutes from "./routes/calendarTaskRoutes.js";
import trashRoutes from "./routes/trashRoutes.js";

const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();

// Fail fast if JWT secret is missing or insecure
getJwtSecret();

// Configure CORS allowed origins with automatic mobile app support
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(o => o && o !== '*')
  : ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:5000', 'https://oviaan.com', 'https://www.oviaan.com'];

const isAllowedOrigin = (origin) => {
  if (!origin) return true; // Native apps, curl, server-to-server
  if (allowedOrigins.includes(origin)) return true;
  if (isExactLocalhostOrigin(origin)) return true;
  if (origin === 'capacitor://localhost' || origin === 'ionic://localhost') {
    return true;
  }
  return false;
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ["websocket", "polling"],
  allowEIO3: true
});


// Make io accessible to our routes
app.set("io", io);
registerOviaanVoiceSocket(io);

io.use(async (socket, next) => {
  try {
    const rawToken =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!rawToken) {
      return next(new Error('Authentication required'));
    }

    const decoded = jwt.verify(rawToken, getJwtSecret());
    const user = await User.findById(decoded.id).select('_id role organizationId mobile email name').lean();
    if (!user) {
      return next(new Error('User not found'));
    }

    const session = await Session.findOne({ token: rawToken, userId: user._id, isRevoked: false }).lean();
    if (!session) {
      return next(new Error('Session expired or revoked'));
    }

    socket.data.user = user;
    socket.data.decodedOrgId = decoded.organizationId || null;
    next();
  } catch (err) {
    next(new Error('Invalid authentication token'));
  }
});

const canAccessSocketRoom = async (user, decodedOrgId, requestedRoom) => {
  if (!user || !requestedRoom) return false;
  const roomStr = String(requestedRoom).trim();
  if (!roomStr) return false;

  if (user.role === 'superadmin') return true;

  if (roomStr.startsWith('patient_')) {
    const targetPatientId = roomStr.slice('patient_'.length);
    if (String(user._id) === targetPatientId) return true;
    if (!mongoose.Types.ObjectId.isValid(targetPatientId)) return false;
    const ownedPatient = await Patient.exists({
      _id: targetPatientId,
      $or: [
        { userId: user._id },
        ...(user.mobile ? [{ mobile: user.mobile }] : []),
      ],
    });
    return Boolean(ownedPatient);
  }

  const userOrgId = user.organizationId ? String(user.organizationId) : null;
  const activeOrgId = decodedOrgId ? String(decodedOrgId) : userOrgId;
  if (activeOrgId && roomStr === activeOrgId) return true;
  if (userOrgId && roomStr === userOrgId) return true;

  if (
    mongoose.Types.ObjectId.isValid(roomStr) &&
    ['orgadmin', 'admin', 'doctor', 'receptionist'].includes(String(user.role || '').toLowerCase())
  ) {
    const targetOrg = await Organization.findById(roomStr).select('ownerId').lean();
    if (!targetOrg) return false;
    if (String(targetOrg.ownerId) === String(user._id)) return true;
    if (userOrgId && mongoose.Types.ObjectId.isValid(userOrgId)) {
      const userOrg = await Organization.findById(userOrgId).select('ownerId').lean();
      if (userOrg?.ownerId && targetOrg.ownerId && String(userOrg.ownerId) === String(targetOrg.ownerId)) {
        return true;
      }
    }
  }

  return false;
};

io.on("connection", (socket) => {
  socket.on("join-tenant", async (tenantId) => {
    try {
      const allowed = await canAccessSocketRoom(socket.data.user, socket.data.decodedOrgId, tenantId);
      if (allowed) {
        socket.join(String(tenantId).trim());
      } else {
        socket.emit("socket-error", { message: "Unauthorized room subscription" });
      }
    } catch {
      socket.emit("socket-error", { message: "Room authorization failed" });
    }
  });

  socket.on("join-pharmacy", async (pharmacyId) => {
    try {
      const user = socket.data.user;
      if (!user || !pharmacyId) return;
      const targetId = String(pharmacyId).trim();
      const ownsPharmacy =
        user.role === 'superadmin' ||
        (user.role === 'pharmacy' &&
          (String(user._id) === targetId ||
            Boolean(await Pharmacy.exists({ _id: targetId, ownerId: user._id }))));
      if (ownsPharmacy) {
        socket.join(`pharmacy_${targetId}`);
      } else {
        socket.emit("socket-error", { message: "Unauthorized pharmacy room" });
      }
    } catch {
      socket.emit("socket-error", { message: "Pharmacy authorization failed" });
    }
  });

  socket.on("disconnect", () => {});
});

/* --------------------------------------------------
S3 Configuration is handled in services/s3Service.js
-------------------------------------------------- */

/* --------------------------------------------------
Connect Database
-------------------------------------------------- */

// Startup DB connection, one-time seeding, crons, and HTTP listener are orchestrated in startServer()



/* --------------------------------------------------
Global Middleware
-------------------------------------------------- */

app.use(securityHeaders);

app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Rejected from origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

app.use(express.json({
  limit: "15mb",
  verify: (req, res, buf) => {
    if (
      req.originalUrl &&
      (req.originalUrl.startsWith("/api/webhook") || req.originalUrl.startsWith("/api/subscriptions/payment-webhook"))
    ) {
      req.rawBody = buf;
    }
  }
}));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(sanitizeMongoOperators);

app.set("io", io);


/* --------------------------------------------------
Multi-Tenant Middleware
-------------------------------------------------- */

app.use(detectTenant);

/* --------------------------------------------------
Server Test Routes
-------------------------------------------------- */

app.get("/test", (req, res) => {
  res.json({
    message: "Server is working 🚀",
    time: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
  });
});

app.get("/", (req, res) => {
  res.send("Hospital API is running 🚑");
});

/* --------------------------------------------------
Multer Memory Storage
-------------------------------------------------- */

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf"
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 35 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const normalized = String(file.mimetype || "").toLowerCase().split(";")[0].trim();
    if (ALLOWED_UPLOAD_MIME_TYPES.has(normalized)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPEG, PNG, WebP, GIF images or PDFs are allowed!"), false);
    }
  },
});

global.upload = upload;

/* --------------------------------------------------
Static Files
-------------------------------------------------- */

app.use(
  "/uploads",
  express.static(path.join(__dirname, "uploads"), {
    dotfiles: "deny",
    index: false,
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Disposition", "inline");
    },
  })
);

/* --------------------------------------------------
API Routes
-------------------------------------------------- */

app.use("/api", clinicActivityMiddleware);

app.use("/api/users", userRoutes);
app.use("/api/clinical-notes", clinicalNoteRoutes);
app.use("/api/patient-notes", patientNoteRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/patients", patientProgressImageRoutes);
app.use("/api/patients", patientProgressComparisonRoutes);
app.use("/api/patients", clinicalNoteRoutes);
app.use("/api/patients", patientNoteRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/translate", translationRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/receptionists", receptionistRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/webhook", webhookRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/consultation-visits", consultationVisitRoutes);
app.use("/api/dental-labs", dentalLabRoutes);

app.use("/api/organizations", organizationRoutes);
app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/superadmin", superAdminRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/chatbot", chatbotRoutes);
app.use("/api/medical-records", medicalRecordRoutes);
app.use("/api/service-requests", serviceRequestRoutes);
app.use("/api/pharmacy", pharmacyRoutes);
app.use("/api/internal-pharmacy", internalPharmacyRoutes);
app.use("/api/products", productRoutes);
app.use("/api/invoice-templates", templateRoutes);
app.use("/api/specializations", specializationRoutes);
app.use("/api/councils", councilRoutes);
app.use("/api/practices", practiceRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/whatsapp", whatsappRoutes);
app.use("/api/whatsapp-credits", whatsappCreditRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/medicines", medicineRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/diagnosis", diagnosisRoutes);
app.use("/api/investigations", investigationRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/prescription-template", prescriptionTemplateRoutes);
app.use("/api/clinic/prescription-template", clinicPrescriptionRoutes);
app.use("/api/follow-up-reminders", followUpReminderRoutes);
app.use("/api/progress-notes", progressNoteRoutes);
app.use("/api/prescription-content-templates", prescriptionContentTemplateRoutes);
app.use("/api/dentist", dentistRoutes);
app.use("/api/dermatology", dermatologyRoutes);
if (nodeEnv !== "production") {
  app.use("/api/dev", authenticateToken, requireSuperAdmin, devRoutes);
}
app.use("/api/community", communityRoutes);
app.use("/api/oviaan-ai", oviaanAiRoutes);
app.use("/api/google-calendar", googleCalendarRoutes);
app.use("/api/calendar-tasks", calendarTaskRoutes);
app.use("/api/trash", trashRoutes);

// Dynamic SEO routes (/sitemap.xml, /robots.txt)
app.use("/", seoRoutes);

let hasRunStartupTasks = false;
async function runStartupSeedsOnce() {
  if (hasRunStartupTasks || process.env.SKIP_STARTUP_SEED === "true") return;
  hasRunStartupTasks = true;
  try {
    await seedGlobalComplaints();
    await seedDiagnosisMaster();
    await seedMedicineMaster();
    await seedInvestigationMaster();
    await seedClinicMedicinesAndProducts();
    const { migrateAllOrganizationsToMonthlyFormat } = await import("./utils/idGenerator.js");
    await migrateAllOrganizationsToMonthlyFormat();
  } catch (seedErr) {
    console.error("Startup seed/migration error:", seedErr.message);
  }
}

/* --------------------------------------------------
Image Upload API
-------------------------------------------------- */

app.post("/api/upload", authenticateToken, (req, res) => {
  upload.single("image")(req, res, async (err) => {
    if (err) {
      console.error("Multer error:", err);
      return res.status(400).json({
        message: err.message || "Upload failed",
      });
    }

    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded. Please ensure you are sending an image or PDF file." });
    }

    try {
      const magicCheck = validateSafeImageOrPdfBuffer(req.file.buffer, req.file.mimetype);
      if (!magicCheck.valid) {
        return res.status(400).json({ message: magicCheck.reason || "Invalid file content" });
      }

      const rawFolder = String(req.body.folderType || req.body.type || "general");
      const folderType = rawFolder.replace(/[^a-zA-Z0-9_-]/g, "_") || "general";
      const organizationId =
        req.user?.role === "superadmin"
          ? (req.tenantId || req.body.organizationId || "global")
          : (req.tenantId || req.user?.organizationId || "global");

      const s3Result = await uploadToS3({
        file: req.file,
        folderType,
        organizationId
      });

      const imageUrl = s3Result.signedUrl || s3Result.fileUrl;

      res.json({
        message: "Image uploaded successfully",
        imageUrl: imageUrl,
        s3Metadata: {
          storageProvider: s3Result.storageProvider,
          s3Bucket: s3Result.s3Bucket,
          s3Key: s3Result.s3Key
        }
      });
    } catch (uploadError) {
      console.error("S3 Upload Error:", uploadError);
      return res.status(500).json({
        message: "Failed to upload file to S3",
      });
    }
  });
});


/* --------------------------------------------------
Global Error Handler
-------------------------------------------------- */

app.use((err, req, res, next) => {
  console.error("Unhandled Error:", err);

  res.status(err.status || 500).json({
    message: process.env.NODE_ENV === "production" ? "Server error" : (err.message || "Server error"),
    error: process.env.NODE_ENV === "development" ? err : {},
  });
});

/* --------------------------------------------------
Serve Frontend (Production)
-------------------------------------------------- */

if (process.env.NODE_ENV === "production") {
  const distCandidates = [
    process.env.FRONTEND_DIST_DIR,
    path.join(__dirname, "..", "Frontend", "dist"),
    path.join(__dirname, "..", "Slotify_client", "dist"),
    path.join(__dirname, "public"),
  ].filter(Boolean);

  const staticRoot = distCandidates.find((dir) =>
    fs.existsSync(path.join(dir, "index.html"))
  );

  if (staticRoot) {
    const BLOCKED_BACKEND_PATH_RE = /^\/(?:config|controllers|cron|middleware|models|node_modules|routes|scratch|scripts|services|socket|utils)(?:\/|$)|^\/(?:\.env.*|server\.js|createSuperAdmin\.js|package(?:-lock)?\.json|web\.config|.*\.traineddata)$/i;

    app.use((req, res, next) => {
      if (BLOCKED_BACKEND_PATH_RE.test(req.path)) {
        return res.sendStatus(404);
      }
      return next();
    });

    app.use(express.static(staticRoot, { index: false, dotfiles: "deny" }));

    const PRIVATE_SEO_PREFIXES = [
      "/api",
      "/admin",
      "/superadmin",
      "/organization",
      "/receptionist",
      "/patient-dashboard",
      "/pharmacy",
      "/login"
    ];

    app.get("*", async (req, res) => {
      const indexPath = path.join(staticRoot, "index.html");
      const isPrivate = PRIVATE_SEO_PREFIXES.some(prefix => req.path.startsWith(prefix));
      if (!isPrivate) {
        try {
          const html = await fs.promises.readFile(indexPath, "utf8");
          const enrichedHtml = await injectSeoMeta(html, req);
          return res.type("html").send(enrichedHtml);
        } catch (e) {
          console.error("SEO HTML injection fallback:", e.message);
        }
      }
      res.sendFile(indexPath);
    });
  } else {
    // Separate API-only deployment (Frontend hosted on another EC2/CDN): return clean 404 instead of missing index.html ENOENT
    app.use((req, res) => {
      res.status(404).json({ message: "Route not found" });
    });
  }
}

/* --------------------------------------------------
Cron Loader
-------------------------------------------------- */

async function initCron() {
  if (process.env.ENABLE_CRON === "true") {
    try {
      const { setupSubscriptionCron } = await import(
        "./cron/subscriptionCron.js"
      );
      const { setupAppointmentReminderCron } = await import(
        "./cron/appointmentReminderCron.js"
      );
      const { setupDailyAdminSummaryCron } = await import(
        "./cron/dailyAdminSummaryCron.js"
      );
      setupSubscriptionCron();
      setupAppointmentReminderCron();
      setupDailyAdminSummaryCron();
      console.log("Subscription, Appointment Reminder, and Daily Summary crons started");
    } catch (err) {
      console.log("Cron not enabled or failed to load:", err.message);
    }
  }
}

/* --------------------------------------------------
Start Server (DB -> One-time Seeds -> Crons -> Listen)
-------------------------------------------------- */

const PORT = process.env.PORT || 5000;

async function startServer() {
  await connectDB();
  await runStartupSeedsOnce();
  await initCron();
  httpServer.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server bootstrap failed:", err);
  process.exit(1);
});

/* --------------------------------------------------
 * Global Error Handlers
 * -------------------------------------------------- */

// Catch uncaught exceptions to prevent silent crash loops
process.on('uncaughtException', (err) => {
  console.error('CRITICAL: Uncaught Exception:', {
    message: err.message,
    stack: err.stack,
    code: err.code,
    syscall: err.syscall
  });
  
  if (err.code === 'EPIPE' || err.code === 'ECONNRESET') {
    console.warn('Recoverable socket error caught. Keeping server alive.');
  }
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
});