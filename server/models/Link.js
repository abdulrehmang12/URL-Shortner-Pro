import mongoose from 'mongoose';

const clickSchema = new mongoose.Schema(
  {
    ipAddress: String,
    userAgent: String,
    referrer: { type: String, default: 'Direct' },
    country: { type: String, default: 'Unknown' },
    city: { type: String, default: 'Unknown' },
    browser: { type: String, default: 'Unknown' },
    os: { type: String, default: 'Unknown' },
    device: { type: String, default: 'Desktop' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const linkSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    destinationUrl: {
      type: String,
      required: true,
      trim: true,
    },
    shortCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    totalClicks: {
      type: Number,
      default: 0,
    },
    clicks: [clickSchema],
  },
  { timestamps: true },
);

export default mongoose.model('Link', linkSchema);
