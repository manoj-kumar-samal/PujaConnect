import mongoose from "mongoose";

const schema = new mongoose.Schema({ _id: { type: String, required: true }, sequence: { type: Number, required: true, default: 0 } });
export const EventCounter = mongoose.model("EventCounter", schema);
