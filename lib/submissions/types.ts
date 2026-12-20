import { z } from "zod";

/**
 * Fragrance suggestion contracts shared by the submission page, admin
 * moderation screens, API routes, and DAL. Dependency-free so client
 * components can import the same limits and shapes.
 */

export const SUBMISSION_STATUSES = ["pending", "approved", "rejected"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_LIMITS = {
  name: 120,
  brandName: 80,
  notesText: 1000,
  reviewNote: 500,
  maxPendingPerUser: 5,
} as const;

export const submissionInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter the fragrance name.")
      .max(
        SUBMISSION_LIMITS.name,
        `Keep the fragrance name to ${SUBMISSION_LIMITS.name} characters or fewer.`
      ),
    brandName: z
      .string()
      .trim()
      .min(1, "Enter the brand name.")
      .max(
        SUBMISSION_LIMITS.brandName,
        `Keep the brand name to ${SUBMISSION_LIMITS.brandName} characters or fewer.`
      ),
    notesText: z
      .string()
      .trim()
      .max(
        SUBMISSION_LIMITS.notesText,
        `Keep notes and context to ${SUBMISSION_LIMITS.notesText} characters or fewer.`
      )
      .optional()
      .default(""),
    confirmed: z
      .boolean()
      .refine((value) => value === true, {
        message:
          "Confirm the information is accurate and may be shared with Scent Match editors.",
      }),
  })
  .strict();

export type SubmissionInput = z.infer<typeof submissionInputSchema>;

export interface UserSubmissionItem {
  id: number;
  name: string;
  brandName: string;
  notesText: string | null;
  status: SubmissionStatus;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface AdminSubmissionItem extends UserSubmissionItem {
  reviewNote: string | null;
  submitter: {
    id: string;
    email: string;
    name: string;
  } | null;
}

export interface AdminSubmissionPage {
  items: AdminSubmissionItem[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export type AdminSubmissionAction = "approve" | "reject";
