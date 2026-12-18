import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    repositoryUrl: { type: String, trim: true, maxlength: 2048, default: null },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true, versionKey: false },
);

serviceSchema.index({ owner: 1, name: 1 });

const Service = mongoose.models.Service || mongoose.model("Service", serviceSchema);

export default Service;
