# Razorpay Test Mode Evidence

Verified on the [deployed NEXORA dashboard](https://nexora-health-iota.vercel.app) with synthetic patient and clinician accounts. All amounts below are simulated.

| Scenario | Result |
| --- | --- |
| Netbanking capture, cancel and refund | Checkout confirmed the booking and cancellation released the slot. Razorpay processed a full test refund. A repeat request and reconciliation returned the same refund with no duplicate. |
| Webhook delivery | The deployed endpoint processed `payment.authorized`, `payment.captured`, `order.paid`, and `refund.processed` from Razorpay Test Mode. |
| Failed payment and natural hold expiry | Meera's bank simulation returned a failed payment with zero captured funds. Neither workspace showed a confirmed appointment from her attempt. Arjun could book the exact slot after the ten-minute hold expired. His test booking was cancelled and refunded during cleanup. |
| Late capture after another patient booked | Arjun booked and paid after Meera's hold expired. Razorpay captured Meera's late ₹150 payment on the original order. NEXORA kept Arjun's booking as the only confirmed one and queued Meera's refund. An admin processed the full test refund and Razorpay reported it as processed. This run reopened the original order through Razorpay's SDK outside the website. |
| Checkout recovery on the updated site | On the deployed site, Meera closed checkout using the new recovery control, checked payment status, and reloaded. The same order was still available through **Resume checkout**. The website-only retest stopped before the late capture and refund. |
| Older Paylater refund | The provider rejected the refund with “invalid request sent.” The payment remained captured, with zero refunded amount and NEXORA status `reconciliation_required`. |

For the evaluator demo, choose **Netbanking** in Razorpay Test Mode and select **Success** on the Razorpay demo bank page. To demonstrate a refund, cancel the appointment and open **Test payments & refunds** as an administrator. Verify the payment's displayed refund status before demonstrating another attempt.
