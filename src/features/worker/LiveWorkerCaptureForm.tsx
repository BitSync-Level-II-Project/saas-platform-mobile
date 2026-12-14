import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BottomTabInset } from "@/constants/theme";
import { WorkerBarcodeField } from "./WorkerBarcodeField";
import { WorkerEvidenceField } from "./WorkerEvidenceField";
import { WorkerEvidencePreview } from "./WorkerEvidencePreview";
import {
  submitLiveWorkerAttempt,
  uploadLiveWorkerPhoto,
  type LiveSubmissionReceipt,
  type LiveWorkerTaskDetail,
} from "./worker-live-api";
import {
  validateWorkerDraft,
  type AttemptPayload,
  type DraftValues,
  type WorkerAnswer,
} from "./worker-offline-model";
import { getWorkerPendingStore } from "./worker-pending";
import { sendAndConfirmLiveAttempt } from "./worker-pending-store";

function generateUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

type Props = {
  task: LiveWorkerTaskDetail;
  accessToken: string;
  organizationId: string;
  workerId: string;
};

function readInitialPending(
  organizationId: string,
  workerId: string,
  taskId: string,
  templateVersionId: string,
): AttemptPayload | null {
  try {
    const body = getWorkerPendingStore().read(
      { organizationId, workerId },
      taskId,
      templateVersionId,
    );
    return body ? (JSON.parse(body) as AttemptPayload) : null;
  } catch {
    return null;
  }
}

export function LiveWorkerCaptureForm({
  task,
  accessToken,
  organizationId,
  workerId,
}: Props) {
  const [initialPending] = useState(() =>
    readInitialPending(
      organizationId,
      workerId,
      task.id,
      task.templateVersionId,
    ),
  );
  const [draft, setDraft] = useState<DraftValues>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [preview, setPreview] = useState<readonly WorkerAnswer[] | null>(
    () => initialPending?.answers ?? null,
  );
  const [attemptId, setAttemptId] = useState<string | null>(
    () => initialPending?.clientAttemptId ?? null,
  );
  const [hasSavedPending, setHasSavedPending] = useState(
    () => initialPending !== null,
  );
  const [receipt, setReceipt] = useState<LiveSubmissionReceipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cameraOwner, setCameraOwner] = useState<string | null>(null);
  const submitLock = useRef(false);

  const disabled = submitting || cameraOwner !== null || receipt !== null;

  function updateAnswer(fieldId: string, value: string | boolean) {
    if (submitting || receipt !== null || hasSavedPending) return;
    if (cameraOwner !== null && cameraOwner !== fieldId) return;
    setDraft((current) => ({ ...current, [fieldId]: value }));
    setErrors([]);
    setPreview(null);
    setAttemptId(null);
  }

  function handleReview() {
    const result = validateWorkerDraft(task.form.fields, draft);
    setErrors(result.errors);
    if (result.errors.length === 0) {
      Keyboard.dismiss();
      setPreview(result.answers);
      setAttemptId((prev) => prev ?? generateUuidV4());
    }
  }

  async function handleSubmit() {
    if (submitLock.current || !preview || !attemptId || receipt) return;
    submitLock.current = true;
    setSubmitting(true);
    setErrors([]);

    try {
      const photoFieldIds = new Set(
        task.form.fields
          .filter((field) => field.type === "photo")
          .map((field) => field.id),
      );
      const uploadedAnswers: WorkerAnswer[] = [];
      for (const answer of preview) {
        if (
          photoFieldIds.has(answer.fieldId) &&
          typeof answer.value === "string" &&
          !answer.value.startsWith("orgs/")
        ) {
          const objectKey = await uploadLiveWorkerPhoto(
            accessToken,
            task.id,
            answer.value,
          );
          uploadedAnswers.push({ fieldId: answer.fieldId, value: objectKey });
        } else {
          uploadedAnswers.push(answer);
        }
      }
      setPreview(uploadedAnswers);

      const store = getWorkerPendingStore();
      const scope = { organizationId, workerId };
      const attempt: AttemptPayload = {
        taskId: task.id,
        templateVersionId: task.templateVersionId,
        clientAttemptId: attemptId,
        answers: uploadedAnswers,
      };
      // Lock editing once persisted so retries always reuse the saved attempt ID.
      store.save(scope, attempt);
      setHasSavedPending(true);

      const confirmed = await sendAndConfirmLiveAttempt({
        store,
        scope,
        attempt,
        send: (payload) => submitLiveWorkerAttempt(accessToken, payload),
      });
      setHasSavedPending(false);
      setReceipt(confirmed);
    } catch (error) {
      setErrors([
        error instanceof Error
          ? error.message
          : "Submission failed. Your answers are saved — tap Retry submit to try again.",
      ]);
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.page} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View>
            <Text style={styles.brand}>SiteTrace</Text>
            <Text style={styles.muted}>Worker workspace · Live</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.badge}>
              {task.code} · {receipt ? receipt.taskStatus : task.statusLabel}
            </Text>
            <Text style={styles.title}>{task.title}</Text>
            <Text style={styles.muted}>
              {task.site} · {task.location} · {task.form.details.name} v
              {task.form.version}
            </Text>
          </View>

          {errors.length > 0 && (
            <View accessibilityRole="alert" style={styles.card}>
              {errors.map((error) => (
                <Text key={error} style={styles.error}>
                  {error}
                </Text>
              ))}
            </View>
          )}

          {receipt ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>
                Submission saved
              </Text>
              <Text style={styles.muted}>
                Your answers were saved to the database and are now visible in
                the manager&apos;s Collected data tab.
              </Text>
              <Text selectable style={styles.muted}>
                Submission ID: {receipt.submissionId}
              </Text>
              <Text selectable style={styles.muted}>
                Attempt ID: {receipt.clientAttemptId}
              </Text>
              <Text style={styles.label}>Task status: {receipt.taskStatus}</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.button}
                onPress={() => router.replace("/")}
              >
                <Text style={styles.buttonText}>Back to assigned tasks</Text>
              </Pressable>
            </View>
          ) : preview === null ? (
            <View style={styles.card}>
              <Text style={styles.heading}>Complete your form</Text>
              {task.form.fields.map((field) => {
                const value = draft[field.id];
                const choices =
                  field.type === "yes-no"
                    ? [
                        { label: "Yes", value: true },
                        { label: "No", value: false },
                      ]
                    : field.type === "dropdown"
                      ? (field.options ?? []).map((option) => ({
                          label: option,
                          value: option,
                        }))
                      : null;

                return (
                  <View key={field.id} style={styles.field}>
                    <Text style={styles.label}>
                      {field.label}
                      {field.required ? " *" : ""}
                    </Text>
                    {choices !== null ? (
                      <View style={styles.row}>
                        {choices.map((option) => (
                          <Pressable
                            key={option.label}
                            accessibilityRole="radio"
                            accessibilityLabel={`${field.label}: ${option.label}`}
                            accessibilityState={{
                              checked: value === option.value,
                              disabled,
                            }}
                            disabled={disabled}
                            onPress={() => updateAnswer(field.id, option.value)}
                            style={[
                              styles.choice,
                              value === option.value && styles.selected,
                            ]}
                          >
                            <Text style={styles.label}>{option.label}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : field.type === "photo" ? (
                      <WorkerEvidenceField
                        uri={typeof value === "string" && value ? value : null}
                        hasEvidence={typeof value === "string" && value.length > 0}
                        required={field.required}
                        readOnly={false}
                        disabled={disabled}
                        onChange={(nextUri) =>
                          updateAnswer(field.id, nextUri ?? "")
                        }
                        cameraEnabled={cameraOwner === field.id}
                        onCameraOpen={() => {
                          if (disabled) return false;
                          setCameraOwner(field.id);
                          return true;
                        }}
                        onCameraClose={() => setCameraOwner(null)}
                      />
                    ) : field.type === "barcode" ? (
                      <WorkerBarcodeField
                        label={field.label}
                        value={typeof value === "string" ? value : ""}
                        disabled={disabled}
                        onChange={(code) => updateAnswer(field.id, code)}
                        cameraEnabled={cameraOwner === field.id}
                        onCameraOpen={() => {
                          if (disabled) return false;
                          setCameraOwner(field.id);
                          return true;
                        }}
                        onCameraClose={() => setCameraOwner(null)}
                      />
                    ) : (
                      <TextInput
                        accessibilityLabel={field.label}
                        style={[
                          styles.input,
                          field.type === "long-text" && styles.multilineInput,
                        ]}
                        editable={!disabled}
                        multiline={field.type === "long-text"}
                        numberOfLines={field.type === "long-text" ? 3 : 1}
                        textAlignVertical={
                          field.type === "long-text" ? "top" : "center"
                        }
                        value={typeof value === "string" ? value : ""}
                        onChangeText={(text) => updateAnswer(field.id, text)}
                        inputMode={field.type === "number" ? "decimal" : "text"}
                        placeholder={
                          field.type === "number"
                            ? "Enter a number"
                            : "Enter your answer"
                        }
                        placeholderTextColor="#717995"
                      />
                    )}
                  </View>
                );
              })}

              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                style={[styles.button, disabled && styles.disabled]}
                onPress={handleReview}
              >
                <Text style={styles.buttonText}>Review answers</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>
                {hasSavedPending ? "Pending submission" : "Review answers"}
              </Text>
              {hasSavedPending && (
                <Text style={styles.muted}>
                  Saved on this device. Retry sends the same attempt ID (
                  {attemptId}).
                </Text>
              )}
              {preview.length === 0 && (
                <Text style={styles.muted}>No answers entered.</Text>
              )}
              {preview.map((answer) => {
                const field = task.form.fields.find(
                  (f) => f.id === answer.fieldId,
                );
                const isPhoto = field?.type === "photo";
                const photoValue =
                  isPhoto && typeof answer.value === "string"
                    ? answer.value
                    : null;
                return (
                  <View key={answer.fieldId} style={styles.field}>
                    <Text style={styles.muted}>
                      {field?.label ?? answer.fieldId}
                    </Text>
                    {photoValue ? (
                      photoValue.startsWith("orgs/") ? (
                        <Text style={styles.label}>Photo uploaded to S3</Text>
                      ) : (
                        <WorkerEvidencePreview uri={photoValue} hasEvidence />
                      )
                    ) : (
                      <Text selectable style={styles.label}>
                        {typeof answer.value === "boolean"
                          ? answer.value
                            ? "Yes"
                            : "No"
                          : String(answer.value)}
                      </Text>
                    )}
                  </View>
                );
              })}

              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                style={[styles.button, submitting && styles.disabled]}
                onPress={() => void handleSubmit()}
              >
                <Text style={styles.buttonText}>
                  {submitting
                    ? "Submitting…"
                    : hasSavedPending
                      ? "Retry submit"
                      : "Submit form"}
                </Text>
              </Pressable>

              {!hasSavedPending && (
                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  style={styles.secondary}
                  onPress={() => {
                    setPreview(null);
                    setErrors([]);
                  }}
                >
                  <Text style={styles.label}>Edit answers</Text>
                </Pressable>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flex: 1, backgroundColor: "#f6f7fb" },
  content: {
    padding: 20,
    paddingBottom: BottomTabInset + 24,
    gap: 20,
    width: "100%",
    maxWidth: 680,
    alignSelf: "center",
  },
  brand: { fontSize: 25, fontWeight: "800", color: "#20223d" },
  muted: { fontSize: 14, lineHeight: 21, color: "#717995" },
  card: {
    padding: 20,
    gap: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e1e5ef",
    backgroundColor: "#fff",
  },
  badge: { color: "#4f46e5", fontSize: 12, fontWeight: "700" },
  title: { fontSize: 22, fontWeight: "700", color: "#20223d" },
  heading: { fontSize: 18, fontWeight: "700", color: "#20223d" },
  field: { gap: 8 },
  label: { fontSize: 15, fontWeight: "600", color: "#20223d" },
  input: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#dce1ed",
    borderRadius: 10,
    backgroundColor: "#fff",
    color: "#20223d",
    fontSize: 16,
  },
  multilineInput: {
    minHeight: 96,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  choice: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#dce1ed",
    borderRadius: 10,
  },
  selected: { backgroundColor: "#ecebff", borderColor: "#4f46e5" },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#4f46e5",
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  secondary: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.6 },
  error: { color: "#b42318", fontSize: 14 },
});
