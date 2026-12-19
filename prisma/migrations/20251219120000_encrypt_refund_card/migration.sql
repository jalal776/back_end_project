-- Encrypted refund PANs are longer than 16 digits, so the digit CHECK cannot stay.
ALTER TABLE "refund_requests" DROP CONSTRAINT "refund_requests_card_digits_check";
ALTER TABLE "refund_requests" ALTER COLUMN "card_number" TYPE VARCHAR(255);
