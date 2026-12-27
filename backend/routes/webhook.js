import express from "express";
import crypto from "crypto";
import { safeTimingCompare } from "../utils/securityHelpers.js";

const router = express.Router();

router.get("/", (req, res) => {
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();
  if (!verifyToken) {
    console.error("[WhatsApp Webhook] WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured.");
    return res.sendStatus(503);
  }

  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && typeof token === "string" && safeTimingCompare(token, verifyToken)) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

router.post("/", (req, res) => {
  const appSecret =
    process.env.WHATSAPP_APP_SECRET?.trim() || process.env.META_APP_SECRET?.trim();
  const isProduction = (process.env.NODE_ENV || "").toLowerCase() === "production";

  if (!appSecret && isProduction) {
    console.error("[WhatsApp Webhook] Missing WHATSAPP_APP_SECRET / META_APP_SECRET in production.");
    return res.sendStatus(503);
  }

  if (appSecret) {
    const signatureHeader = String(req.headers["x-hub-signature-256"] || "");
    const rawBody = req.rawBody;
    if (!rawBody || !signatureHeader.startsWith("sha256=")) {
      return res.sendStatus(401);
    }
    const expectedSig = `sha256=${crypto
      .createHmac("sha256", appSecret)
      .update(rawBody)
      .digest("hex")}`;
    if (!safeTimingCompare(signatureHeader, expectedSig)) {
      return res.sendStatus(401);
    }
  }

  const entry = req.body?.entry?.[0];
  const changes = entry?.changes?.[0];
  const value = changes?.value;

  if (value?.statuses) {
    for (const status of value.statuses) {
      const recipient = status.recipient_id;
      const state = status.status;
      const msgId = status.id;

      if (state === "failed") {
        const error = status.errors?.[0];
        console.error(`[WhatsApp Status Update] Message ${msgId} to ${recipient} FAILED.`);
        console.error(
          `[WhatsApp Error Detail] Code: ${error?.code} | Message: ${error?.title} - ${error?.message}`
        );
      } else {
        console.log(`[WhatsApp Status Update] Message ${msgId} to ${recipient} status: ${state}`);
      }
    }
  }

  return res.sendStatus(200);
});

export default router;
