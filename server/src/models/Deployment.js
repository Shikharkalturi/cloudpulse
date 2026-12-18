import mongoose from "mongoose";

const deploymentSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    environment: { type: String, enum: ["dev", "staging", "prod"], required: true },
    version: { type: String, required: true, trim: true, maxlength: 200 },
    commitSha: { type: String, trim: true, maxlength: 128, default: null },
    externalId: { type: String, trim: true, maxlength: 200, default: null },
    status: {
      type: String,
      enum: ["started", "succeeded", "failed"],
      default: "succeeded",
      required: true,
    },
    startedAt: { type: Date, required: true, default: Date.now },
    finishedAt: { type: Date, default: null },
    source: { type: String, enum: ["manual", "webhook"], required: true },
  },
  { timestamps: true, versionKey: false },
);

deploymentSchema.index({ service:  1, status: 1, startedAt: -1 });
deploymentSchema.index(
  { service: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: "string" } } },
);

const Deployment = mongoose.models.Deployment || mongoose.model("Deployment", deploymentSchema);

export default Deployment;
