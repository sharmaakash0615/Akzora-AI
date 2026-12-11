import User from "../models/User.js";
import Payment from "../models/Payment.js";
import Razorpay from "razorpay";
import crypto from "crypto";
import mongoose from "mongoose";

const plans = [
    {
        _id: "basic",
        name: "Basic",
        price: 10,
        credits: 100,
        features: [
            '100 text generations',
            '50 image generations',
            'Standard support',
            'Access to basic models'
        ]
    },
    {
        _id: "pro",
        name: "Pro",
        price: 20,
        credits: 500,
        features: [
            '500 text generations',
            '200 image generations',
            'Priority support',
            'Access to pro models',
            'Faster response time'
        ]
    },
    {
        _id: "premium",
        name: "Premium",
        price: 30,
        credits: 1000,
        features: [
            '1000 text generations',
            '500 image generations',
            '24/7 VIP support',
            'Access to premium models',
            'Dedicated account manager'
        ]
    }
];

// Razorpay instance
const razorpayInstance = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});


// 1) API Controller for getting all plans

export const getPlans = async (req, res) => {
    try {
        res.json({
            success: true,
            plans
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// 2) API Controller for purchasing a plan

export const purchasePlan = async (req, res) => {
    try {
        const { planId } = req.body;
        const userId = req.user._id;

        // Find selected plan
        const plan = plans.find(plan => plan._id === planId);

        if (!plan) {
            return res.status(400).json({
                success: false,
                message: "Invalid plan"
            });
        }

        // Create Razorpay Order
        const options = {
            amount: Math.round(plan.price * 100),
            currency: "INR",
            receipt: `receipt_${Date.now()}`
        };

        const order = await razorpayInstance.orders.create(options);

        // Create new Payment
        await Payment.create({
            userId: userId,
            planId: plan._id,
            amount: plan.price,
            credits: plan.credits,
            razorpayOrderId: order.id,
            isPaid: false
        });

        return res.json({
            success: true,
            order,
            key: process.env.RAZORPAY_KEY_ID
        });

    } catch (error) {
        console.log("Purchase Plan Error:", error.message);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// 3) API Controller for verifying payment

export const verifyPayment = async (req, res) => {
    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        const userId = req.user._id;

        // Find payment
        const payment = await Payment.findOne({
            userId,
            razorpayOrderId: razorpay_order_id
        });

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: "Payment not found"
            });
        }

        // Check if already paid
        if (payment.isPaid) {
            return res.json({
                success: true,
                message: "Payment already verified"
            });
        }

        // Generate expected signature
        const body =
            payment.razorpayOrderId + "|" + razorpay_payment_id;

        const expectedSignature = crypto
            .createHmac(
                "sha256",
                process.env.RAZORPAY_KEY_SECRET
            )
            .update(body)
            .digest("hex");

        const signatureBuffer = Buffer.from(razorpay_signature || "");
        const expectedBuffer = Buffer.from(expectedSignature);

        const isAuthentic =
            signatureBuffer.length === expectedBuffer.length &&
            crypto.timingSafeEqual(signatureBuffer, expectedBuffer);

        if (!isAuthentic) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment signature"
            });
        }

        // Verify payment details with Razorpay
        const razorpayPayment =
            await razorpayInstance.payments.fetch(razorpay_payment_id);

        if (
            razorpayPayment.order_id !== payment.razorpayOrderId ||
            razorpayPayment.status !== "captured" ||
            razorpayPayment.amount !== Math.round(payment.amount * 100) ||
            razorpayPayment.currency !== "INR"
        ) {
            return res.status(400).json({
                success: false,
                message: "Payment is not captured or details do not match"
            });
        }

        // Atomically mark payment as paid and add credits
        const session = await mongoose.startSession();

        try {
            await session.withTransaction(async () => {

                const updatedPayment = await Payment.findOneAndUpdate(
                    {
                        _id: payment._id,
                        isPaid: false
                    },
                    {
                        $set: {
                            isPaid: true,
                            razorpayPaymentId: razorpay_payment_id,
                            razorpaySignature: razorpay_signature
                        }
                    },
                    {
                        new: true,
                        session
                    }
                );

                // Prevent duplicate credit addition
                if (!updatedPayment) {
                    return;
                }

                const updatedUser = await User.updateOne(
                    { _id: userId },
                    {
                        $inc: {
                            credits: payment.credits
                        }
                    },
                    { session }
                );

                if (updatedUser.matchedCount !== 1) {
                    throw new Error("User not found");
                }
            });

        } finally {
            await session.endSession();
        }

        return res.json({
            success: true,
            message: "Payment successful. Credits added!"
        });

    } catch (error) {
        console.log("Verify Payment Error:", error.message);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};


// 4) Razorpay Webhook Controller

export const razorpayWebhook = async (req, res) => {

    let session;

    try {

        const webhookSignature = req.headers["x-razorpay-signature"];

        // Check raw request body
        if (!Buffer.isBuffer(req.body) || !webhookSignature) {
            return res.status(400).json({
                success: false,
                message: "Invalid webhook request"
            });
        }

        // Generate expected webhook signature
        const expectedSignature = crypto
            .createHmac(
                "sha256",
                process.env.RAZORPAY_WEBHOOK_SECRET
            )
            .update(req.body)
            .digest("hex");

        // Compare signatures
        const receivedBuffer = Buffer.from(webhookSignature, "hex");
        const expectedBuffer = Buffer.from(expectedSignature, "hex");

        const isAuthentic =
            receivedBuffer.length === expectedBuffer.length &&
            crypto.timingSafeEqual(receivedBuffer, expectedBuffer);

        if (!isAuthentic) {
            return res.status(400).json({
                success: false,
                message: "Invalid webhook signature"
            });
        }

        // Parse webhook body after signature verification
        const event = JSON.parse(req.body.toString("utf8"));

        // Handle successful payment
        if (event.event === "payment.captured") {

            const razorpayPayment = event.payload?.payment?.entity;

            if (!razorpayPayment?.order_id || !razorpayPayment?.id) {
                return res.status(400).json({
                    success: false,
                    message: "Payment details missing"
                });
            }

            session = await mongoose.startSession();

            await session.withTransaction(async () => {

                // Find payment using Razorpay order ID
                const payment = await Payment.findOne({
                    razorpayOrderId: razorpayPayment.order_id
                }).session(session);

                if (!payment) {
                    throw new Error("Payment record not found");
                }

                // Verify payment amount and currency
                if (
                    razorpayPayment.status !== "captured" ||
                    razorpayPayment.amount !== Math.round(payment.amount * 100) ||
                    razorpayPayment.currency !== "INR"
                ) {
                    throw new Error("Payment details do not match");
                }

                // Mark payment as paid only once
                const updatedPayment = await Payment.findOneAndUpdate(
                    {
                        _id: payment._id,
                        isPaid: false
                    },
                    {
                        $set: {
                            isPaid: true,
                            razorpayPaymentId: razorpayPayment.id
                        }
                    },
                    {
                        new: true,
                        session
                    }
                );

                // Add credits only if payment was updated
                if (updatedPayment) {

                    const updatedUser = await User.updateOne(
                        { _id: payment.userId },
                        {
                            $inc: {
                                credits: payment.credits
                            }
                        },
                        { session }
                    );

                    if (updatedUser.matchedCount !== 1) {
                        throw new Error("User not found");
                    }
                }

            });
        }

        // Handle failed payment
        if (event.event === "payment.failed") {
            console.log("Razorpay payment failed");
        }

        // Acknowledge webhook
        return res.status(200).json({
            success: true,
            message: "Webhook received successfully"
        });

    } catch (error) {

        console.log("Razorpay Webhook Error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Webhook processing failed"
        });

    } finally {

        if (session) {
            await session.endSession();
        }
    }
};
