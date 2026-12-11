
import axios from "axios";
const backendUrl = import.meta.env.VITE_BACKEND_URL;

// Load Razorpay Checkout script
const loadRazorpay = () => {
    return new Promise((resolve) => {
        if (window.Razorpay) {
            return resolve(true);
        }

        const script = document.createElement("script");

        script.src = "https://checkout.razorpay.com/v1/checkout.js";

        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);

        document.body.appendChild(script);
    });
};


// Purchase plan using Razorpay
export const purchasePlan = async (planId, token) => {
    try {
        // 1. Load Razorpay script
        const isLoaded = await loadRazorpay();

        if (!isLoaded) {
            alert("Razorpay SDK failed to load. Check your internet connection.");
            return;
        }

        // 2. Create order from backend
        const { data } = await axios.post(
            `${backendUrl}/api/payment/purchase`,
            { planId },
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        if (!data.success) {
            throw new Error(data.message || "Order creation failed");
        }

        // 3. Razorpay Checkout options
        const options = {
            key: data.key,
            amount: data.order.amount,
            currency: data.order.currency,
            name: "Akzora AI",
            description: "Purchase AI Credits",
            order_id: data.order.id,

            theme: {
                color: "#7C3AED"
            },

            // 4. Payment successful
            handler: async function (response) {
                try {
                    // Send payment details to backend
                    const verifyResponse = await axios.post(
                        `${backendUrl}/api/payment/verify`,
                        response,
                        {
                            headers: {
                                Authorization: `Bearer ${token}`
                            }
                        }
                    );

                    if (verifyResponse.data.success) {
                        alert("Payment successful! Credits added.");
                        window.location.reload();
                    } else {
                        alert(
                            verifyResponse.data.message ||
                            "Payment verification failed"
                        );
                    }

                } catch (error) {
                    console.error("Verification Error:", error);

                    alert(
                        error.response?.data?.message ||
                        "Payment verification failed. Contact support if money was deducted."
                    );
                }
            },

            modal: {
                ondismiss: function () {
                    console.log("Payment window closed by user");
                }
            }
        };

        // 5. Open Razorpay Checkout
        const razorpay = new window.Razorpay(options);

        razorpay.on("payment.failed", function (response) {
            console.error("Payment Failed:", response.error);

            alert(
                response.error.description ||
                "Payment failed. Please try again."
            );
        });

        razorpay.open();

    } catch (error) {
        console.error("Purchase Error:", error);

        alert(
            error.response?.data?.message ||
            error.message ||
            "Something went wrong"
        );
    }
};
