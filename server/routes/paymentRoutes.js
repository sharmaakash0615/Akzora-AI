
import express from "express";
import {
    getPlans,
    purchasePlan,
    verifyPayment
} from "../controllers/paymentController.js";

import { protect } from "../middlewares/auth.js";

const paymentRouter = express.Router();

// Get all available plans
paymentRouter.get("/plans", getPlans);

// Purchase a plan and create Razorpay order
paymentRouter.post("/purchase", protect, purchasePlan);

// Verify Razorpay payment
paymentRouter.post("/verify", protect, verifyPayment);

export default paymentRouter;
