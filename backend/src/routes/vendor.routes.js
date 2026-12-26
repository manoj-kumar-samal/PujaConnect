import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { listVendors, getVendor, createVendor, updateVendor, changeVendorStatus } from "../controllers/vendor.controller.js";

export const vendorRouter = Router();
vendorRouter.use(authenticate);
vendorRouter.get("/", listVendors);
vendorRouter.post("/", createVendor);
vendorRouter.get("/:id", getVendor);
vendorRouter.patch("/:id", updateVendor);
vendorRouter.patch("/:id/status", changeVendorStatus);
