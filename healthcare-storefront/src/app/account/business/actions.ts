"use server";

import { change } from "@/lib/api/change";
import { textFrom, type FormState } from "@/lib/api/form";
import { api } from "@/lib/api/server";
import type { Application } from "@/lib/labels";

const applicationFrom = (form: FormData) => ({
  legalName: textFrom(form, "legalName"),
  gstin: textFrom(form, "gstin"),
  businessType: textFrom(form, "businessType") as Application["businessType"],
  contactName: textFrom(form, "contactName"),
  contactPhone: textFrom(form, "contactPhone"),
});

export async function apply(_state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/business-applications", { body: applicationFrom(form) }), "Application sent.");
}

export async function resubmit(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/business-applications/{id}/resubmit", { params: { path: { id } }, body: applicationFrom(form) }), "Application sent again.");
}

export async function uploadDocument(id: string, _state: FormState, form: FormData): Promise<FormState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { message: "Choose a file.", fields: { file: "Choose a file." } };
  if (file.size > 5 * 1024 * 1024) return { message: "The file is too big.", fields: { file: "Use a file of 5 MB or less." } };
  const kind = textFrom(form, "kind") as Application["documents"][number]["kind"];
  return change(
    form,
    () =>
      api.POST("/v1/store/business-applications/{id}/documents", {
        params: { path: { id }, query: { kind, fileName: file.name.slice(-150) } },
        // The contract describes the file as text. It is sent as it is.
        body: file as unknown as string,
        bodySerializer: (body) => body as unknown as File,
        headers: { "Content-Type": "application/octet-stream" },
      }),
    "Document added.",
  );
}

export async function deleteDocument(id: string, documentId: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/business-applications/{id}/documents/{documentId}", { params: { path: { id, documentId } } }), "Document deleted.");
}

export async function inviteMember(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(
    form,
    () => api.POST("/v1/store/business-applications/{id}/members", { params: { path: { id } }, body: { email: textFrom(form, "email") } }),
    "If this email has a Healtheasy account, the person can now accept. Otherwise ask them to register, then invite them again.",
  );
}

export async function cancelInvitation(id: string, invitationId: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/business-applications/{id}/invitations/{invitationId}", { params: { path: { id, invitationId } } }), "Invitation cancelled.");
}

export async function removeMember(id: string, memberId: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/business-applications/{id}/members/{memberId}", { params: { path: { id, memberId } } }), "Removed.");
}

export async function acceptInvitation(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.POST("/v1/store/account/business-invitations/{id}/accept", { params: { path: { id } } }), "You have joined the business.");
}

export async function declineInvitation(id: string, _state: FormState, form: FormData): Promise<FormState> {
  return change(form, () => api.DELETE("/v1/store/account/business-invitations/{id}", { params: { path: { id } } }), "Invitation declined.");
}
