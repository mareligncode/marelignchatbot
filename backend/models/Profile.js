import mongoose from 'mongoose'

const localizedSectionSchema = new mongoose.Schema(
  {
    bio: { type: String, default: '', trim: true, maxlength: 1500 },
    services: { type: String, default: '', trim: true, maxlength: 1500 },
    myWork: { type: String, default: '', trim: true, maxlength: 2000 },
    prices: { type: String, default: '', trim: true, maxlength: 2000 },
    contactInfo: { type: String, default: '', trim: true, maxlength: 1000 },
  },
  { _id: false },
)

const profileSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      default: 'owner',
    },
    displayName: {
      type: String,
      default: 'Marelign',
      trim: true,
      maxlength: 80,
    },
    headline: {
      type: String,
      default: 'Developer · Social Media Manager · Facebook Ads Specialist · AI Enthusiast',
      trim: true,
      maxlength: 200,
    },
    location: {
      type: String,
      default: 'Ethiopia',
      trim: true,
      maxlength: 100,
    },
    bio: {
      type: String,
      default:
        'I am Marelign, a developer, social media manager, Facebook Ads specialist, and AI enthusiast based in Ethiopia. I build modern web apps and Telegram bots (MERN stack), manage social media growth, and run result-focused Meta/Facebook ad campaigns.',
      trim: true,
      maxlength: 1500,
    },
    services: {
      type: String,
      default:
        '- Web & MERN Stack Development (React, Node.js, Express, MongoDB)\n- Custom Telegram Bots & AI Automation\n- Social Media Management & Content Strategy (hooks, reels, captions)\n- Facebook / Meta Ads Setup, Targeting & Optimization',
      trim: true,
      maxlength: 1500,
    },
    myWork: {
      type: String,
      default:
        '1) Personal AI Telegram Bot (Sample)\nMERN stack + Telegraf + Gemini AI bot with an admin dashboard to manage tasks, notes, and client replies.\n\n2) Local Business Facebook Ads Campaign (Sample)\nCreated scroll-stopping hooks and click-to-message ads to generate consistent customer inquiries.\n\n3) Social Media Content Plan (Sample)\nMonthly content calendar with Reel hooks, captions, and posting strategy for higher engagement.',
      trim: true,
      maxlength: 2000,
    },
    prices: {
      type: String,
      default:
        'Sample Starting Packages (edit these anytime in your dashboard):\n\n- Custom Telegram Bot: Starting from 5,000 ETB (depends on features)\n- Facebook / Meta Ads Setup: Starting from 3,000 ETB / campaign (ad spend not included)\n- Social Media Management: Starting from 6,000 ETB / month\n- MERN Website / Web App: Custom quote based on pages & features\n\nSend me your project details for an exact quote!',
      trim: true,
      maxlength: 2000,
    },
    contactInfo: {
      type: String,
      default:
        'Sample Contact Info (edit in your dashboard):\n- Telegram: @your_username\n- Phone / WhatsApp: +251 9XX XXX XXX\n- Email: yourname@example.com\n- Location: Ethiopia (Addis Ababa / EAT)\n\nSend me a message right here and I will reply personally!',
      trim: true,
      maxlength: 1000,
    },
    extraInstructions: {
      type: String,
      default:
        'Respond warmly, clearly, and confidently in the first person ("I", "me", "my"). Match the visitor\'s language (English, Amharic, or Afaan Oromo). Never invent prices, clients, or results.',
      trim: true,
      maxlength: 2000,
    },
    // Optional native translations (blank fields cleanly fall back to English)
    translations: {
      am: { type: localizedSectionSchema, default: () => ({}) },
      om: { type: localizedSectionSchema, default: () => ({}) },
    },
  },
  { timestamps: true },
)

export default mongoose.model('Profile', profileSchema)
