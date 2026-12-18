import mongoose from "mongoose";

const costRecordSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true, index: true },
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    year: { type: Number, required: true, min: 2000, max: 9999 },
    month: { type: Number, required: true, min: 1, max: 12 },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z]{3}$/ },
    category: {
      type: String,
      enum: ["compute", "storage", "network", "database", "other"],
      required: true,
    },
  },
  { timestamps: true, versionKey: false },
);

costRecordSchema.index({ service: 1, year: 1, month: 1, currency: 1, category: 1 });

const CostRecord = mongoose.models.CostRecord || mongoose.model("CostRecord", costRecordSchema);

export default CostRecord;
