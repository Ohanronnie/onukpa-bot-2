import { Client, LocalAuth } from "whatsapp-web.js";
import type { Message } from "whatsapp-web.js";
import qrcode from "qrcode-terminal";
// Ambient module declaration for qrcode-terminal (dynamic import at runtime)

import { z } from "zod";

// --- Configuration / Static Data ---
const BRAND = "Remedy Muba Massage";
const TAGLINE = "Where wellness meets your touch.";

const SERVICES = [
  "Swedish Relaxation Massage",
  "Four Hands Massage",
  "Shiatsu Massage",
  "Erotic Nuru Body Massage",
  "Lingerie Lingam Massage",
  "Happy Moment",
  "Hot Stone Massage",
  "Deep Tissue Massage",
  "Sport Massage",
  "Couple Massage",
  "Yoni Massage",
  "Two Therapy",
];

const PRICING = {
  "60": "GHS XXX",
  "90": "GHS XXX",
  "120": "GHS XXX",
};

const THERAPIST_NUMBER = "0592555337"; // used if user requests to speak to therapist

// --- Zod Schemas ---
const MainMenuSchema = z.union([
  z.literal("1"),
  z.literal("2"),
  z.literal("3"),
  z.literal("4"),
]);
const InOutSchema = z.union([z.literal("1"), z.literal("2")]);
const UrgencySchema = z.union([z.literal("1"), z.literal("2")]);
const ServiceChoiceSchema = z.string().refine((s) => {
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= SERVICES.length;
});

const FreeTextSchema = z.string().min(1);

// Booking data shape
type BookingData = {
  mode?: "in-call" | "out-call";
  urgency?: "normal" | "urgent";
  location?: string;
  datetime?: string;
  service?: string;
};

type SessionState =
  | "MAIN"
  | "BOOKING_MODE"
  | "BOOKING_URGENCY"
  | "BOOKING_LOCATION"
  | "BOOKING_DATETIME"
  | "BOOKING_SERVICE"
  | "BOOKING_CONFIRM";

type Session = {
  state: SessionState;
  booking: BookingData;
};

const sessions = new Map<string, Session>();

// --- Helpers ---
function formatMainMenu() {
  return `👋🏽 Welcome to ${BRAND}\n${TAGLINE}\n\nHow can we help you today?\n1️⃣ Book a Massage\n2️⃣ Explore Our Services\n3️⃣ View Pricing\n4️⃣ Speak to a Therapist`;
}

function formatServices() {
  return `Here’s what we offer:\n\n${SERVICES.map(
    (s, i) => `${i + 1}. ${s}`
  ).join(
    "\n"
  )}\n\nReply with the number to book a service, or type *menu* to return.`;
}

function formatPricing() {
  return `💰 Our standard price list:\n• 60 mins: ${PRICING["60"]}\n• 90 mins: ${PRICING["90"]}\n• 120 mins: ${PRICING["120"]}\n\n(Out-call sessions may include a transport fee)\n\nReply with 1 to Book Now or type *menu* to return.`;
}

function startBooking(chatId: string) {
  sessions.set(chatId, { state: "BOOKING_MODE", booking: {} });
  return `Please choose your service type:\n1️⃣ In-Call (Visit us at East Legon, American House)\n2️⃣ Out-Call (Therapist comes to you)`;
}

function bookingSummary(b: BookingData) {
  return `✅ Booking summary:\n• Service Type: ${
    b.mode ?? "—"
  }\n• Appointment: ${b.urgency ?? "—"}\n• Date & Time: ${
    b.datetime ?? "—"
  }\n• Massage Type: ${b.service ?? "—"}\n• Location: ${b.location ?? "—"}`;
}

async function routeToTherapist(msg: Message, client: Client) {
  const contact = await msg.getContact();
  const notify = `User ${contact.number} requested to speak to a therapist. Please follow up.`;
  try {
    // attempt to notify therapist/owner - send to therapist number if available
    await client.sendMessage(THERAPIST_NUMBER + "@c.us", notify);
    return "Please hold on while we connect you to a therapist. 🧑🏽‍⚕️";
  } catch (e) {
    return "Please hold on while we connect you to a therapist. (We failed to send a direct notification; someone will follow up soon.)";
  }
}

// --- Message Handler ---
export function initWhatsAppBot() {
  const client = new Client({ authStrategy: new LocalAuth() });
  console.log(client);
  // Display QR in terminal for first-time authentication. If qrcode-terminal is
  // installed it will render a scannable QR; otherwise we print the QR string.
  client.on("qr", (qr) => {
    console.log(qr);
    (async () => {
      try {
        qrcode.generate(qr, { small: true });
        console.log("Scan the above QR code with WhatsApp to authenticate.");
      } catch (e) {
        console.log(
          "QR string (install qrcode-terminal to render in terminal):"
        );
        console.log(qr);
        console.log("Install with: npm install qrcode-terminal");
      }
    })();
  });

  client.on("ready", () => {
    console.log("WhatsApp client ready");
  });

  client.on("message", async (msg) => {
    const chat = await msg.getChat();
    const from = chat.id._serialized;
    const raw = (msg.body || "").trim();
    const lower = raw.toLowerCase();

    // Allow quick 'menu' keyword to reset
    if (lower === "menu" || lower === "main") {
      sessions.delete(from);
      await msg.reply(formatMainMenu());
      return;
    }

    const session = sessions.get(from);

    // If no session, show main menu and set MAIN state
    if (!session) {
      sessions.set(from, { state: "MAIN", booking: {} });
      await msg.reply(formatMainMenu());
      return;
    }

    // Top-level MAIN handling
    if (session.state === "MAIN") {
      // Expect 1-4
      const parsed = MainMenuSchema.safeParse(raw);
      if (!parsed.success) {
        await msg.reply(
          "❓ Sorry, I didn't get that. Please reply with a number:\n1️⃣ Book a Massage\n2️⃣ Explore Our Services\n3️⃣ View Pricing\n4️⃣ Speak to a Therapist"
        );
        return;
      }

      switch (parsed.data) {
        case "1": {
          await msg.reply(startBooking(from));
          return;
        }
        case "2": {
          sessions.set(from, { state: "MAIN", booking: {} });
          await msg.reply(formatServices());
          return;
        }
        case "3": {
          sessions.set(from, { state: "MAIN", booking: {} });
          await msg.reply(formatPricing());
          return;
        }
        case "4": {
          // go to speak to therapist flow
          const reply = await routeToTherapist(msg, client);
          sessions.delete(from);
          await msg.reply(reply);
          return;
        }
      }
    }

    // Booking flow handling
    if (session.state.startsWith("BOOKING")) {
      switch (session.state) {
        case "BOOKING_MODE": {
          const p = InOutSchema.safeParse(raw);
          if (!p.success) {
            await msg.reply(
              "Please reply with 1 for In-Call or 2 for Out-Call."
            );
            return;
          }
          session.booking.mode = p.data === "1" ? "in-call" : "out-call";
          session.state = "BOOKING_URGENCY";
          sessions.set(from, session);
          await msg.reply(
            "Would you like:\n1️⃣ Normal Appointment\n2️⃣ Urgent Appointment (within 1 hour, subject to availability)"
          );
          return;
        }

        case "BOOKING_URGENCY": {
          const p = UrgencySchema.safeParse(raw);
          if (!p.success) {
            await msg.reply("Please reply with 1 for Normal or 2 for Urgent.");
            return;
          }
          session.booking.urgency = p.data === "1" ? "normal" : "urgent";
          if (session.booking.mode === "out-call") {
            session.state = "BOOKING_LOCATION";
            sessions.set(from, session);
            await msg.reply(
              "📍 Please share your location (send your pin) or type your area."
            );
            return;
          }
          session.state = "BOOKING_DATETIME";
          sessions.set(from, session);
          await msg.reply(
            "📅 Please type or select your preferred date & time (e.g., 2025-10-07 15:00)."
          );
          return;
        }

        case "BOOKING_LOCATION": {
          // Accept either location message or free text
          if (msg.location) {
            session.booking.location = `${msg.location.latitude},${msg.location.longitude}`;
          } else {
            const p = FreeTextSchema.safeParse(raw);
            if (!p.success) {
              await msg.reply(
                "Please share your location pin or type your area."
              );
              return;
            }
            session.booking.location = p.data;
          }
          session.state = "BOOKING_DATETIME";
          sessions.set(from, session);
          await msg.reply(
            "📅 Please type or select your preferred date & time (e.g., 2025-10-07 15:00)."
          );
          return;
        }

        case "BOOKING_DATETIME": {
          const p = FreeTextSchema.safeParse(raw);
          if (!p.success) {
            await msg.reply(
              "Please type a valid date & time for your appointment."
            );
            return;
          }
          session.booking.datetime = p.data;
          session.state = "BOOKING_SERVICE";
          sessions.set(from, session);
          await msg.reply(
            `Which massage would you like?\n\n${SERVICES.map(
              (s, i) => `${i + 1}. ${s}`
            ).join("\n")}\n\nReply with the number of your choice.`
          );
          return;
        }

        case "BOOKING_SERVICE": {
          const p = ServiceChoiceSchema.safeParse(raw);
          if (!p.success) {
            await msg.reply(
              "Please reply with the number of the massage you want from the list."
            );
            return;
          }
          const idx = Number(raw) - 1;
          session.booking.service = SERVICES[idx];
          session.state = "BOOKING_CONFIRM";
          sessions.set(from, session);
          await msg.reply(
            bookingSummary(session.booking) +
              "\n\nA therapist will confirm shortly. Reply *confirm* to finalize or *menu* to cancel."
          );
          return;
        }

        case "BOOKING_CONFIRM": {
          if (lower === "confirm") {
            // handoff - in real app you'd persist booking and notify staff
            const contact = await msg.getContact();
            const notify = `New booking from ${
              contact.number
            }:\n${bookingSummary(session.booking)}`;
            try {
              await client.sendMessage(THERAPIST_NUMBER + "@c.us", notify);
            } catch (e) {
              console.warn("Failed to notify therapist:", e);
            }
            sessions.delete(from);
            await msg.reply(
              "✅ Thank you! Your booking has been received. A therapist will confirm shortly."
            );
            return;
          }
          // allow user to edit by replying with menu or specific step; for simplicity, send fallback
          await msg.reply(
            "Reply *confirm* to finalize your booking or *menu* to return to main menu."
          );
          return;
        }
      }
    }

    // If message didn't match any flow
    await msg.reply(
      "❓ Sorry, I didn't get that. Please reply with a number:\n1️⃣ Book a Massage\n2️⃣ Explore Our Services\n3️⃣ View Pricing\n4️⃣ Speak to a Therapist"
    );
  });

  client
    .initialize()
    .catch((e) => console.error("Failed to initialize WhatsApp client", e));

  return client;
}

// Export API for other modules
export default initWhatsAppBot;
