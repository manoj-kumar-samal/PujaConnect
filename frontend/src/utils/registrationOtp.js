export function getRegistrationOtpState(registration = {}) {
  const resendAfterSeconds = Number(registration.resendAfterSeconds);
  const verificationPending = registration.verificationPending === true;
  const otpExpired = registration.otpExpired === true;
  const attemptsExhausted = registration.attemptsExhausted === true;
  let message = "";

  if (verificationPending && registration.codeSent) {
    message = "A new verification code has been sent to your email.";
  } else if (verificationPending && otpExpired) {
    message = "Your previous code has expired. Resend a new code when the cooldown ends.";
  } else if (verificationPending && attemptsExhausted) {
    message = "This code can no longer be used. Resend a new code when the cooldown ends.";
  } else if (verificationPending) {
    message = "Email verification is already pending. Enter the code previously sent; no new email was sent.";
  }

  return {
    verificationPending,
    otpExpired,
    attemptsExhausted,
    resendAfterSeconds: Number.isFinite(resendAfterSeconds) ? Math.max(0, Math.ceil(resendAfterSeconds)) : 0,
    message
  };
}
