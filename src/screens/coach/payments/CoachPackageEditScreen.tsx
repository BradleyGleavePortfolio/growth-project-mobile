/**
 * CoachPackageEditScreen — create or edit a single package, with archive +
 * share actions on edit.
 *
 * Single screen for both modes is intentional: the form is short enough
 * that a separate "create" screen would just be a wrapper around the same
 * inputs. Mode is derived from the `packageId` param: null → create.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  CommonActions,
  type NavigationProp,
  type ParamListBase,
  type RouteProp,
} from "@react-navigation/native";

import {
  coachPackagesApi,
  CoachPackage,
  isLivePackage,
  PackageBillingInterval,
  PackageCreateInput,
  PackageUpdateInput,
  trialDaysChange,
  preservePackageStats,
} from "../../../api/packagesApi";
import { errorCode, errorMessage } from "../../../types/common";
import {
  createPackageOnce,
  intentStorageCopy,
  IntentStorageError,
  loadIntent,
  clearIntent,
  type PackageCreateIntent,
} from "../../../lib/coachSetup/packageCreateIntent";
import {
  describeError,
  isSubCoachBillingBlocked,
} from "../../../lib/coachSetup/errors";
import { coachSetupApi } from "../../../api/coachSetupApi";
import { mediumTap, successTap, warningTap } from "../../../utils/haptics";
import { track } from "../../../lib/analytics";
import { useTheme } from "../../../theme/ThemeProvider";
import { featureFlags } from "../../../config/featureFlags";
import type { SemanticTokens, Tokens } from "../../../theme/tokens";
import { colors, gold, layout, radius, typography } from "../../../theme/tokens";
import { useFieldInView } from "../../../ui/layout/keepInView";
import { useScreenInsets } from "../../../ui/layout/Screen";
import GreenBack from "../../../components/coach/GreenBack";
import { Masthead, mealStyles } from "../meals/mealUi";
import { parseDollarsToCents } from "../../../utils/currency";
import {
  packagePriceHelper,
  packagePriceIssue,
} from "../../../utils/packagePrice";
import {
  describePackageSaveFailure,
  type PackageSaveFailure,
} from "../../../utils/packageSaveFailure";
import {
  isTrialErrorCode,
  parseTrialDays,
  TRIAL_COPY,
  TRIAL_DAY_PRESETS,
  trialErrorMessage,
} from "../../../utils/packageTrial";
import { signOut } from "../../../services/authActions";
import {
  buildPackageShareUrl,
  isValidPackageShareToken,
} from "../../../utils/packageShare";
import { toAuthErrorDetail } from "../../../utils/authErrorDetail";
import { nameOrNull } from "../../../utils/userName";
import { useCurrentUser } from "../../../hooks/useCurrentUser";
import { EVERY_PACKAGE_INCLUDES_COACHING } from "../../../constants/packageCoachingCopy";
import PackageDetailSurface, {
  type PackageDetailViewModel,
} from "../../client/packageDetail/PackageDetailSurface";
import { useScreenAreaKeyboardOffset, useWindowInsets } from "../../../ui/layout/ScreenArea";
import { KeyboardAvoidingView } from "../../../ui/layout/KeyboardAvoidingView";

type ParamList = {
  CoachPackageEdit: {
    packageId: string | null;
    // Future: once `GET /v1/coach/packages/:id` is deployed on the
    // backend this nav param can become optional and the screen can
    // refresh from the server on mount. Until then we rely on the list
    // row being passed through nav params so the form has the data it
    // needs.
    initialPackage?: CoachPackage | null;
  };
};
interface Props {
  navigation: NavigationProp<ParamListBase>;
  route: RouteProp<ParamList, "CoachPackageEdit">;
}

/**
 * #321 (Opus B-321-5) + B-347-4: "Make <name> live" publishes the stored row,
 * so it waits for a save while the form has edits.
 */
export const SAVE_BEFORE_PUBLISH = "Save your changes before making this live.";

/** ALM-D119 Option 1, approved by the owner (#ALM-E131): shown in place of Share until Get paid is finished. */
export const FINISH_GET_PAID_TO_SHARE =
  "Finish Get paid setup to share this package.";

/**
 * Can this coach take payments? From GET /coach/connect/status, read the way
 * the Get paid tick and Money read it (state "active"). "head_coach": a
 * sub-coach, whose money is the head coach's (403 sub_coach_billing_blocked).
 */
type PayGate = "loading" | "ready" | "not_ready" | "error" | "head_coach";

const INTERVAL_OPTIONS: Array<{
  label: string;
  value: PackageBillingInterval;
}> = [
  { label: "One-time", value: "one_time" },
  { label: "Monthly", value: "monthly" },
  { label: "Quarterly", value: "quarterly" },
  { label: "Yearly", value: "yearly" },
];

/** The backend's own message on a coded 400, never a transport string. */
function serverMessageOf(err: unknown): string | null {
  const data = (err as { response?: { data?: unknown } } | null)?.response?.data;
  if (data && typeof data === "object") {
    const message = (data as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return null;
}

export default function CoachPackageEditScreen({ navigation, route }: Props) {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const { width, fontScale } = useWindowDimensions();
  // What stands under a field comes over the keyboard with it: the price's line and two lines of its rule.
  const { ref: scrollRef, ...fieldInView } = useFieldInView(
    PRICE_LINE + UNDER_FIELD + 2 * typography.bodySmall.lineHeight * fontScale,
    useScreenInsets().top,
  );
  const { semanticColors, tokens } = useTheme();
  const styles = useMemo(
    () => makeStyles(semanticColors, tokens),
    [semanticColors, tokens],
  );
  const currentUser = useCurrentUser();
  const { packageId, initialPackage } = route.params;
  const isEdit = Boolean(packageId);

  const [loaded, setLoaded] = useState(!isEdit || Boolean(initialPackage));
  const [original, setOriginal] = useState<CoachPackage | null>(
    initialPackage ?? null,
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priceText, setPriceText] = useState("");
  const [billingInterval, setBillingInterval] =
    useState<PackageBillingInterval>("monthly");
  const [trialText, setTrialText] = useState("");
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  // B-329-1 (B-COACH-5): a create from this editor is durable like the
  // wizard's. Its Idempotency-Key and body are on disk before the request
  // leaves; reopening the editor after a kill resumes that same create.
  const coachId = currentUser?.id ?? null;
  const createIntent = useRef<PackageCreateIntent | null>(null);
  const [resumedCreate, setResumedCreate] = useState(false);
  useEffect(() => {
    if (isEdit) return;
    let live = true;
    void loadIntent(coachId, "editor").then((read) => {
      if (!live || read.kind !== "found" || createIntent.current) return;
      const it = read.intent;
      createIntent.current = it;
      setTitle(it.input.title);
      setDescription(it.input.description ?? "");
      setPriceText((it.input.priceCents / 100).toFixed(2));
      setBillingInterval(it.input.billingInterval);
      setTrialText(it.input.trialDays ? String(it.input.trialDays) : "");
      setResumedCreate(true);
    });
    return () => {
      live = false;
    };
  }, [isEdit, coachId]);

  useEffect(() => {
    if (!packageId) {
      track("coach_package_create_opened");
      return;
    }
    track("coach_package_edit_opened", { package_id: packageId });
    // Future-route: switch to coachPackagesApi.get(packageId) once
    // `GET /v1/coach/packages/:id` is deployed. Today the row is passed
    // through nav params from CoachPackagesListScreen so the edit screen
    // can render without hitting an undeployed route.
    if (initialPackage) {
      setOriginal(initialPackage);
      setTitle(initialPackage.title ?? "");
      setDescription(initialPackage.description ?? "");
      setPriceText(((initialPackage.priceCents ?? 0) / 100).toFixed(2));
      setBillingInterval(initialPackage.billingInterval);
      setTrialText(
        initialPackage.trialDays ? String(initialPackage.trialDays) : "",
      );
      setLoaded(true);
      return;
    }
    Alert.alert(
      "Could not load package",
      "Open the package from the list to edit it.",
      [{ text: "OK", onPress: () => navigation.goBack() }],
    );
    setLoaded(true);
  }, [packageId, initialPackage, navigation]);

  const validate = useCallback((): {
    payload: PackageCreateInput | null;
    message: string | null;
  } => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      return { payload: null, message: "Please give the package a name." };
    }
    const cents = parseDollarsToCents(priceText);
    // S-FEE: free (exactly $0, one-time) or $19.99 and up. B-347-1: the free
    // first package from setup keeps saving at its unchanged $0 one-time
    // price; a $0 recurring price is still refused.
    const priceIssue = packagePriceIssue(cents, billingInterval, original);
    if (cents == null || priceIssue) {
      return { payload: null, message: priceIssue };
    }
    // B-TRIALS-2 — same rule as the backend (#656): 0..30 days, renewing
    // plans only; a one-time package always sends 0. Features are still not
    // stored by the backend (#321 B-321-4 + B-347-2), so the editor does not
    // offer them.
    const trial = parseTrialDays(trialText, billingInterval);
    if (!trial.ok) {
      return { payload: null, message: trial.message };
    }
    const trialDays = trial.days;
    return {
      payload: {
        title: trimmedTitle,
        description: description.trim() || null,
        priceCents: cents,
        billingInterval,
        intervalCount:
          billingInterval === "weekly" ? original?.intervalCount ?? 1 : 1,
        trialDays,
      },
      message: null,
    };
  }, [title, description, priceText, billingInterval, trialText, original]);

  // #321 (Opus B-321-5) + B-347-4: the form differs from the saved row.
  // Publishing then would put the SAVED terms on sale while the screen shows
  // others, so "Make <name> live" waits until the coach saves.
  const unsaved = useMemo(() => {
    if (!original) return false;
    const cents = parseDollarsToCents(priceText);
    // B-TRIALS-2: a typed trial the server does not have yet is unsaved too.
    const trial = parseTrialDays(trialText, billingInterval);
    return (
      title.trim() !== (original.title ?? "").trim() ||
      (description.trim() || null) !==
        ((original.description ?? "").trim() || null) ||
      cents !== (original.priceCents ?? 0) ||
      billingInterval !== original.billingInterval ||
      !trial.ok ||
      trialDaysChange(original, { billingInterval, trialDays: trial.days }) !==
        undefined
    );
  }, [original, title, description, priceText, billingInterval, trialText]);

  // Retry from the failure dialog runs the latest save (current form state).
  const handleSaveRef = useRef<() => Promise<void>>(async () => undefined);
  const showSaveFailure = useCallback(
    (
      f: PackageSaveFailure,
      retry: () => void = () => void handleSaveRef.current(),
    ) => {
      warningTap();
      const legacyBilling = f.action === "billing";
      const title = legacyBilling ? "Package change was not allowed" : f.title;
      const message = legacyBilling
        ? "The server did not allow this package change. Your changes are still here. Open Money to review payment setup, or contact support."
        : f.message;
      setError(message);
      const close = { text: "Close", style: "cancel" as const };
      const support = {
        text: "Contact support",
        onPress: () => navigation.navigate("SupportInbox"),
      };
      const buttons: Array<{
        text: string;
        style?: "cancel";
        onPress?: () => void;
      }> = [];
      switch (f.action) {
        case "retry":
          buttons.push({ text: "Try again", onPress: retry });
          if (f.support) buttons.push(support);
          buttons.push(close);
          break;
        case "sign_in":
          buttons.push({ text: "Sign in", onPress: () => void signOut() }, close);
          break;
        case "billing":
          buttons.push(
            {
              text: "Open Money",
              // COACHTABS: Money is its own tab when coachTabsV2 is on.
              onPress: () =>
                featureFlags.coachTabsV2
                  ? navigation.navigate("MoneyStack", { screen: "CoachMoney", pop: true })
                  : navigation.navigate("CoachMoney"),
            },
            support,
            close,
          );
          break;
        case "back_to_packages":
          buttons.push({
            text: "Back to packages",
            onPress: () => navigation.navigate("CoachPackagesList"),
          });
          if (f.support) buttons.push(support);
          buttons.push(close);
          break;
        default:
          buttons.push({ text: "OK" });
      }
      Alert.alert(title, message, buttons);
    },
    [navigation],
  );

  // OR-112-16 + B-329-1: one create attempt = one Idempotency-Key and one
  // body, stored on the device before the request leaves (see
  // lib/coachSetup/packageCreateIntent.ts). Every retry, including after the
  // app restarts, re-sends that pair, so the backend returns the package it
  // already made instead of a second one.
  const saveInFlight = useRef(false);

  const handleSave = useCallback(async () => {
    if (saveInFlight.current) return;
    const v = validate();
    if (!v.payload) {
      setError(v.message ?? "Invalid input.");
      warningTap();
      return;
    }
    setError("");
    setSaving(true);
    saveInFlight.current = true;
    try {
      if (isEdit && original) {
        // #321 (B-321-3): billing goes to the backend only when the coach
        // changed it, so a name or description edit never touches the price
        // configuration (no pricing lock, no floor re-check, no cadence
        // drift). A changed cadence is sent and checked against the row the
        // server answers (B-345-1 / B-345-2, PACKAGE_UPDATE_NOT_APPLIED).
        const { billingInterval: nextInterval, intervalCount, ...rest } =
          v.payload;
        // B-TRIALS-3 (C-338-3): trial_days goes on the wire only when the
        // trial changed.
        const trialDays = trialDaysChange(original, v.payload);
        const updated: PackageUpdateInput =
          nextInterval !== original.billingInterval
            ? { ...rest, billingInterval: nextInterval, intervalCount, trialDays }
            : { ...rest, trialDays };
        const res = await coachPackagesApi.update(original.id, updated);
        setOriginal(preservePackageStats(res.data, original));
        successTap();
        Alert.alert("Package updated", "Changes saved.");
      } else {
        const owner = coachId;
        let earlier = createIntent.current;
        if (!earlier) {
          // A failed storage read is not "nothing was sent": stop instead.
          const read = await loadIntent(owner, "editor");
          if (read.kind === "unreadable")
            throw new IntentStorageError("unreadable");
          if (read.kind === "no_account")
            throw new IntentStorageError("no_account");
          if (read.kind === "found") earlier = read.intent;
        }
        let latest: CoachPackage | null = null;
        const created = await createPackageOnce({
          coachId: owner,
          scope: "editor",
          input: v.payload,
          earlier,
          deps: {
            create: async (body, key) => {
              const r = await coachPackagesApi.create(body, key);
              latest = r.data;
              return r;
            },
            update: async (id, body) => {
              const r = await coachPackagesApi.update(id, body);
              latest = r.data;
              return r;
            },
          },
          onIntent: (next) => {
            createIntent.current = next;
          },
        });
        // A create finished in an earlier session (killed before it opened
        // the package): read the row back by saving the same details.
        const res: { data: CoachPackage } = latest
          ? { data: latest }
          : await coachPackagesApi.update(created.packageId, v.payload);
        createIntent.current = null;
        await clearIntent(owner, "editor");
        setResumedCreate(false);
        successTap();
        track("coach_package_created", { package_id: res.data.id });
        // After create, replace the route so back arrow returns to the
        // list rather than the empty create form. Native stack `replace`
        // lives on `@react-navigation/native-stack`, but the screen
        // declares the loose ParamListBase prop type — use the universal
        // CommonActions.reset equivalent via dispatch with a single route.
        navigation.dispatch(
          CommonActions.navigate({
            name: "CoachPackageEdit",
            params: { packageId: res.data.id, initialPackage: res.data },
          }),
        );
        return;
      }
    } catch (err) {
      const code = errorCode(err);
      if (err instanceof IntentStorageError) {
        const copy = intentStorageCopy(err);
        Alert.alert(copy.title, copy.body);
      } else if (isTrialErrorCode(code)) {
        // B-TRIALS-2 — coded trial refusal: say exactly what to change.
        const message = trialErrorMessage(code, serverMessageOf(err));
        warningTap();
        setError(message);
        Alert.alert(TRIAL_COPY.errorTitle, message);
      } else if (isEdit) {
        // #321 (Sol B-321-1): status + machine code decide the message and
        // the next action; unknown failures carry a reference (request_id)
        // and are reported to Sentry. The form keeps the coach's edits.
        showSaveFailure(
          describePackageSaveFailure(err, "update", billingInterval),
        );
      } else {
        // B-329-1: a create is durable (its key and body stay on the device
        // until it lands), so it keeps the wizard's create failure copy.
        const f = describeError(err, "create this package");
        Alert.alert(f.title, f.body);
      }
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }, [validate, isEdit, original, navigation, coachId, showSaveFailure,
    billingInterval]);
  handleSaveRef.current = handleSave;

  // B-347-3 + S-FEE round 4: a draft made here (or skipped in setup) goes
  // live from the editor (POST :id/publish, the wizard's route; the backend
  // applies the $19.99 floor to a first publish); a live package can be taken
  // off sale. The row the server answers decides what the screen shows next.
  const [publishing, setPublishing] = useState(false);
  const publishInFlight = useRef(false); // a second tap can come before the page is drawn again
  const handlePublishToggleRef = useRef<() => Promise<void>>(
    async () => undefined,
  );
  const handlePublishToggle = useCallback(async () => {
    if (!original || publishInFlight.current) return;
    const mode = isLivePackage(original) ? "unpublish" : "publish";
    // The button is disabled while the form has edits; the line under it
    // says why (SAVE_BEFORE_PUBLISH).
    if (mode === "publish" && unsaved) {
      warningTap();
      return;
    }
    mediumTap();
    setError("");
    publishInFlight.current = true;
    setPublishing(true);
    try {
      const res =
        mode === "publish"
          ? await coachPackagesApi.publish(original.id)
          : await coachPackagesApi.unpublish(original.id);
      setOriginal(preservePackageStats(res.data, original));
      if (mode === "unpublish") {
        successTap();
        track("coach_package_unpublished", { package_id: original.id });
        Alert.alert(
          "Package unpublished",
          "New clients cannot buy it now. Current clients keep their access.",
        );
      } else if (isLivePackage(res.data)) {
        successTap();
        track("coach_package_published", { package_id: original.id });
        Alert.alert("Package is live", `${res.data.title} is live.`);
      } else {
        Alert.alert(
          "Still a draft",
          `TGP did not confirm ${res.data.title} as live, so clients cannot see it yet. Try again.`,
        );
      }
    } catch (err) {
      showSaveFailure(
        describePackageSaveFailure(err, mode, original.billingInterval),
        () => void handlePublishToggleRef.current(),
      );
    } finally {
      publishInFlight.current = false;
      setPublishing(false);
    }
  }, [original, unsaved, showSaveFailure]);
  handlePublishToggleRef.current = handlePublishToggle;

  const handleArchive = useCallback(() => {
    if (!original) return;
    const onSale = isLivePackage(original);
    warningTap();
    Alert.alert(
      "Archive this package?",
      "Archived packages cannot be sold again. TGP checks for clients with access or ongoing payments before archiving." +
        (onSale
          ? " To stop new sales while keeping existing clients, use Unpublish package instead."
          : ""),
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: async () => {
            setArchiving(true);
            try {
              const res = await coachPackagesApi.archive(original.id);
              setOriginal(res.data);
              successTap();
              track("coach_package_archived", { package_id: original.id });
            } catch (err) {
              Alert.alert(
                "Could not archive",
                toAuthErrorDetail(err).code === "PACKAGE_HAS_ACTIVE_SUBSCRIBERS"
                  ? "This package has clients with access or ongoing payments, so it cannot be archived. " +
                    (onSale
                      ? "Use Unpublish package to stop new sales without changing current clients' access."
                      : "It is already off sale. Use View subscribers to review its clients.")
                  : errorMessage(
                      err,
                      "The package could not be archived. Check your connection, then tap Archive again.",
                    ),
              );
            } finally {
              setArchiving(false);
            }
          },
        },
      ],
    );
  }, [original]);

  // SWITCH-ON-M (B), OR-DYN-16: Share link sells the saved package, so unsaved
  // edits do not hold it back. A package with no token mints one
  // (POST /v1/coach/packages/:id/share-link); the link is built only by
  // buildPackageShareUrl from a token that passes isValidPackageShareToken, never
  // from the reply's share_url. Every failure shows the one Alert line. A tap
  // while a mint is in flight does nothing, so one tap makes one call.
  const shareInFlight = useRef(false);
  const handleShare = useCallback(async () => {
    if (!original || shareInFlight.current) return;
    shareInFlight.current = true;
    mediumTap();
    try {
      let token: unknown = original.shareToken;
      if (!isValidPackageShareToken(token)) {
        try {
          token = (await coachPackagesApi.mintShareLink(original.id)).data
            .shareToken;
        } catch {
          token = null;
        }
        if (!isValidPackageShareToken(token)) {
          Alert.alert(
            "Could not share",
            "The share link could not be made. Tap Share link to try again.",
          );
          return;
        }
        const minted = token;
        setOriginal((o) =>
          o && o.id === original.id ? { ...o, shareToken: minted } : o,
        );
      }
      const url = buildPackageShareUrl(token);
      try {
        await Share.share({
          message: `Join my coaching package: ${original.title}\n${url}`,
          url,
        });
        track("coach_package_shared", { package_id: original.id });
      } catch {
        // User dismissed; non-actionable.
      }
    } finally {
      shareInFlight.current = false;
    }
  }, [original]);

  // FIX-1085-2, ALM-D119 Option 1 (#ALM-E131): Share shows only once the coach
  // can take payments. Until then the coach sees FINISH_GET_PAID_TO_SHARE and a
  // Get paid button (FIX-1085-3, the picked drawing). While the read loads neither shows; a failed first read
  // offers Try again; a failed re-read keeps the last answer. The screen reads
  // again on focus, so coming back from Get paid shows Share once it is ready.
  const shareable =
    isEdit &&
    !!original &&
    isLivePackage(original) &&
    original.currency === "usd";
  const [payGate, setPayGate] = useState<PayGate>("loading");
  const payReading = useRef(false);
  const readPayGate = useCallback(async () => {
    if (payReading.current) return;
    payReading.current = true;
    try {
      const view = await coachSetupApi.connectStatus();
      setPayGate(view.state === "active" ? "ready" : "not_ready");
    } catch (err) {
      setPayGate((prev) =>
        isSubCoachBillingBlocked(err)
          ? "head_coach"
          : prev === "ready" || prev === "not_ready"
            ? prev
            : "error",
      );
    } finally {
      payReading.current = false;
    }
  }, []);
  useEffect(() => {
    if (!shareable) return;
    void readPayGate();
    return navigation.addListener?.("focus", () => void readPayGate());
  }, [shareable, navigation, readPayGate]);

  // Unpublish acts at once, so a tap aimed at a row that has just moved away may not land on it. Share link moves none
  // (its place is kept while Stripe is asked); a sentence that comes in over Get paid does.
  const rowsMovedAt = useRef(0);
  const handleUnpublish = () => {
    if (Date.now() - rowsMovedAt.current > ROWS_SETTLE_MS) void handlePublishToggle();
  };

  // The coach's own display name for the preview header. Falls back to a
  // neutral label rather than inventing data — the buyer-facing public route
  // resolves the real coach profile server-side at purchase time.
  // NAME-LEFTOVERS-M: a name saved as an email address is no name (userName.ts).
  const coachDisplayName = useMemo(() => {
    const parts = [currentUser?.firstName, currentUser?.lastName];
    return (
      nameOrNull(currentUser?.name, currentUser?.email) ??
      nameOrNull(parts.filter(Boolean).join(" "), currentUser?.email) ??
      "You"
    );
  }, [currentUser]);

  // Build the preview view model from the LIVE draft fields so the coach sees
  // their unsaved edits, falling back to saved values where a field is empty.
  // No network round-trip: everything here comes from local state + `original`.
  const previewViewModel = useMemo<PackageDetailViewModel>(() => {
    const cents = parseDollarsToCents(priceText) ?? original?.priceCents ?? 0;
    // B-321-4 + B-347-2: the preview shows only what clients will really see:
    // no features (they do not reach the server). B-TRIALS-2: the typed trial
    // does reach the server, so the preview shows it.
    const trialParse = parseTrialDays(trialText, billingInterval);
    const trialDays = trialParse.ok && trialParse.days > 0 ? trialParse.days : null;
    return {
      id: original?.id ?? "preview",
      title: title.trim() || "Untitled package",
      description: description.trim() || null,
      priceCents: cents,
      currency: original?.currency ?? "usd",
      billingInterval,
      intervalCount: original?.intervalCount ?? 1,
      trialDays,
      features: [],
      coach: { displayName: coachDisplayName, bio: null },
    };
  }, [
    priceText,
    billingInterval,
    trialText,
    title,
    description,
    original,
    coachDisplayName,
  ]);

  // The green top (shared Masthead) is the first thing in the scroll area: it scrolls away with the form, so the field in
  // use has the room an open keyboard leaves. A pull shows green above it.
  const top = (
    <Masthead
      // 1.9: "package" stands whole on a 320 pt phone at the largest text.
      title={
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.9} style={styles.title}>
          {isEdit ? "Edit package" : "New package"}
        </Text>
      }
      trailing={<GreenBack onPress={() => navigation.goBack()} />}
    >
      <View style={styles.above} />
    </Masthead>
  );
  if (!loaded) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          {top}
          <View accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }} style={styles.still}>
            {[0, 1, 2].map((i) => <View key={i} style={[mealStyles.card, mealStyles.ghost, styles.ground]} />)}
          </View>
        </ScrollView>
      </View>
    );
  }

  const archived = original?.status === "archived";
  const draft = isEdit && !!original && !archived && !isLivePackage(original);
  // S-FEE — inline price rule under the field, as the coach types.
  const priceInlineIssue = priceText.trim()
    ? packagePriceIssue(parseDollarsToCents(priceText), billingInterval, original)
    : null;
  // Pricing is immutable once a package has active subscribers — surface that
  // up-front (helper copy) and again if the backend rejects a price change.
  const pricingLocked = isEdit &&
    (original?.pricingLocked ?? (original?.subscriberCount ?? 0) > 0);
  // The digits stand at 48 and get smaller with their number and the text size, so twelve of them fit a 320 pt phone.
  // Half an em is Cormorant's widest lining digit (0.493) and a hair.
  const priceSize = Math.min(48, Math.floor(
    (width - 2 * layout.gutter) / (Math.max(priceText.length, 6) * 0.5 * fontScale)));
  const billingPart = { width: partWidth(width, fontScale, INTERVAL_OPTIONS.length, 63) };
  const trialPart = { width: partWidth(width, fontScale, TRIAL_DAY_PRESETS.length + 1, 54) };

  return (
    <KeyboardAvoidingView
      keyboardVerticalOffset={keyboardOffset}
      style={styles.container}
      testID="coach-package-edit"
    >
      <ScrollView
        ref={scrollRef}
        // An iPhone does not bring the field in use over the keyboard by itself; Android brings the field alone.
        {...fieldInView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {top}
        {archived ? (
          <View style={styles.archivedBanner}>
            <Ionicons
              name="archive-outline"
              size={18}
              color={gold[700]}
            />
            <Text style={styles.archivedText}>
              This package is archived. It cannot be sold or changed. Create a
              new package instead. Current clients keep their access.
            </Text>
          </View>
        ) : null}
        {/* First on the page, so it is in sight when a sold package opens, however long the description (#203-E194). */}
        {pricingLocked ? (
          <View style={styles.lockNotice} accessibilityRole="text">
            <Ionicons
              name="lock-closed"
              size={18}
              color={gold[700]}
            />
            <Text style={styles.lockNoticeText}>
              Pricing is locked after subscribers join. Create a new package for
              new pricing.
            </Text>
          </View>
        ) : null}

        <Label semanticColors={semanticColors} tokens={tokens}>
          Name
        </Label>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. 12-week transformation"
          style={styles.input}
          placeholderTextColor={semanticColors.textMuted}
          maxLength={120}
        />

        <Label semanticColors={semanticColors} tokens={tokens}>
          Description
        </Label>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="What's included? Who is this for?"
          style={[styles.input, styles.inputMultiline]}
          placeholderTextColor={semanticColors.textMuted}
          multiline
          maxLength={1000}
        />
        <Text style={styles.priceHelperText} testID="package-one-to-one-note">
          {EVERY_PACKAGE_INCLUDES_COACHING}
        </Text>

        <Label semanticColors={semanticColors} tokens={tokens}>
          Price ({(original?.currency ?? "usd").toUpperCase()})
        </Label>
        <View style={styles.priceLine}>
          <TextInput
            value={priceText}
            onChangeText={setPriceText}
            placeholder="199.00"
            style={[styles.price, { fontSize: priceSize }]}
            placeholderTextColor={semanticColors.textMuted}
            keyboardType="decimal-pad"
            maxLength={12}
          />
        </View>
        <Text
          testID="package-price-helper"
          style={
            priceInlineIssue ? styles.priceIssueText : styles.priceHelperText
          }
        >
          {priceInlineIssue ?? packagePriceHelper(billingInterval)}
        </Text>

        <Label semanticColors={semanticColors} tokens={tokens}>
          Billing
        </Label>
        {billingInterval === "weekly" ? (
          <Text style={[styles.priceHelperText, styles.weekly]} testID="package-weekly-note">
            Billed weekly. Leave this as it is to keep weekly billing, or pick
            another option to change it.
          </Text>
        ) : null}
        <View style={styles.segment}>
          {INTERVAL_OPTIONS.map((opt) => {
            const active = billingInterval === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[styles.segmentItem, billingPart, active && styles.segmentItemActive]}
                onPress={() => setBillingInterval(opt.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={opt.label}
              >
                <Text
                  maxFontSizeMultiplier={PART_TEXT_MAX}
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {billingInterval !== "one_time" ? (
          <>
            <Label semanticColors={semanticColors} tokens={tokens}>{TRIAL_COPY.label}</Label>
            <View style={styles.segment} testID="trial-presets">
              {[0, ...TRIAL_DAY_PRESETS].map((days) => {
                const current = parseTrialDays(trialText, billingInterval);
                const active = current.ok && current.days === days;
                const label = days === 0 ? TRIAL_COPY.noneLabel : TRIAL_COPY.presetLabel(days);
                return (
                  <TouchableOpacity
                    key={days}
                    testID={`trial-preset-${days}`}
                    style={[styles.segmentItem, trialPart, active && styles.segmentItemActive]}
                    onPress={() => setTrialText(days === 0 ? "" : String(days))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={days === 0 ? "No free trial" : `${days}-day free trial`}
                  >
                    <Text maxFontSizeMultiplier={PART_TEXT_MAX} style={[styles.segmentText, active && styles.segmentTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              testID="trial-days-input"
              value={trialText}
              onChangeText={setTrialText}
              placeholder="Days, 1 to 30"
              style={[styles.input, styles.trialDays]}
              placeholderTextColor={semanticColors.textMuted}
              keyboardType="number-pad"
              maxLength={2}
              accessibilityLabel="Free trial length in days"
            />
            <Text style={styles.trialHelp}>{TRIAL_COPY.help}</Text>
          </>
        ) : null}

        {resumedCreate ? (
          <Text style={styles.resumedText} testID="package-edit-resumed">
            Your package from earlier is saved here. Tap Create package to
            finish that same package.
          </Text>
        ) : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.primaryBtn, saving && styles.primaryBtnDisabled]}
          onPress={handleSave}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel={isEdit ? "Save changes" : "Create package"}
        >
          {saving ? (
            <ActivityIndicator color={semanticColors.textOnAccent} />
          ) : (
            <Text style={styles.primaryBtnText}>
              {isEdit ? "Save changes" : "Create package"}
            </Text>
          )}
        </TouchableOpacity>

        {isEdit && original ? (
          <>
            {/* What the package asks for now: to go live, its link, or Get paid. */}
            {draft ? (
              <View testID="package-edit-draft">
                <Text style={styles.resumedText}>
                  {original.title} is saved as a draft. Clients cannot see it
                  until it is live.
                </Text>
                <TouchableOpacity
                  style={[
                    styles.secondaryBtn,
                    (publishing || unsaved) && styles.primaryBtnDisabled,
                  ]}
                  onPress={() => void handlePublishToggle()}
                  disabled={publishing || unsaved}
                  accessibilityRole="button"
                  accessibilityLabel={`Make ${original.title} live`}
                  accessibilityState={{
                    busy: publishing,
                    disabled: publishing || unsaved,
                  }}
                  testID="package-edit-publish"
                >
                  <Text style={styles.secondaryBtnText}>
                    {publishing ? "Making it live" : `Make ${original.title} live`}
                  </Text>
                </TouchableOpacity>
                {unsaved ? (
                  <Text
                    style={styles.priceHelperText}
                    testID="package-edit-publish-unsaved"
                  >
                    {SAVE_BEFORE_PUBLISH}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* The buyer pages answer 404 for a draft, an archived or a non-USD package. */}
            {shareable && payGate === "ready" ? (
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={handleShare}
                accessibilityRole="button"
                accessibilityLabel="Share package link"
              >
                <Ionicons
                  name="share-outline"
                  size={20}
                  color={semanticColors.accent}
                />
                <Text style={styles.secondaryBtnText}>Share link</Text>
              </TouchableOpacity>
            ) : shareable && payGate === "loading" ? (
              // The place of Share link, as tall as it is at this text size, so the rows under it stay under the thumb.
              <View
                style={[styles.secondaryBtn, styles.checking]}
                testID="package-share-checking"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text style={styles.secondaryBtnText}> </Text>
              </View>
            ) : shareable && payGate === "not_ready" ? (
              // The picked Option 1 drawing: a plain helper line, then a Get paid button.
              <View testID="package-share-needs-get-paid">
                <Text style={styles.resumedText}>
                  {FINISH_GET_PAID_TO_SHARE}
                </Text>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() =>
                    navigation.navigate("CoachSetup", { section: "get_paid" })
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Get paid"
                  testID="package-share-get-paid"
                >
                  <Ionicons
                    name="card-outline"
                    size={20}
                    color={semanticColors.accent}
                  />
                  <Text style={styles.secondaryBtnText}>Get paid</Text>
                </TouchableOpacity>
              </View>
            ) : shareable && payGate === "error" ? (
              <View testID="package-share-check-failed">
                <Text style={styles.resumedText}>
                  This could not be checked just now.
                </Text>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => {
                    setPayGate("loading");
                    void readPayGate();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Try again"
                >
                  <Text style={styles.secondaryBtnText}>Try again</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.rows} onLayout={() => { rowsMovedAt.current = Date.now(); }}>
              <ActionRow
                styles={styles}
                label="Preview as client"
                onPress={() => {
                  mediumTap();
                  setPreviewOpen(true);
                }}
              />
              {/* PR-17 M2 — entry point to the content-authoring screen. */}
              <ActionRow
                styles={styles}
                label="Manage content"
                onPress={() =>
                  navigation.navigate("CoachPackageContents", {
                    packageId: original.id,
                    title: original.title,
                  })
                }
              />
              <ActionRow
                styles={styles}
                label="View subscribers"
                text={original.statsAvailable === false ? undefined : `View subscribers (${original.subscriberCount})`}
                onPress={() =>
                  navigation.navigate("CoachPackageSubscribers", {
                    packageId: original.id,
                    title: original.title,
                  })
                }
              />
              {!draft && !archived ? (
                <View testID="package-edit-live">
                  <ActionRow
                    styles={styles}
                    label="Unpublish package"
                    line="On sale. Unpublishing stops new sales; current clients keep access."
                    lineTestID="package-publish-state"
                    busy={publishing}
                    onPress={handleUnpublish}
                  />
                </View>
              ) : null}
              <ActionRow
                styles={styles}
                label="Archive package"
                text={archived ? "Archived" : undefined}
                off={archived}
                busy={archiving}
                onPress={handleArchive}
              />
            </View>
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={previewOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPreviewOpen(false)}
      >
        <View style={styles.container}>
          <PreviewBar styles={styles}>
            <TouchableOpacity
              onPress={() => setPreviewOpen(false)}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Close preview"
            >
              <Ionicons
                name="close"
                size={24}
                color={semanticColors.textOnAccent}
              />
            </TouchableOpacity>
            <Text accessibilityRole="header" style={styles.topTitle}>Client preview</Text>
            <View style={styles.backBtn} />
          </PreviewBar>
          {/* coachPreview mode: checkout CTA is disabled and never calls a
              checkout session. No network fetch — the view model is built from
              the live draft + saved `original`. */}
          <PackageDetailSurface
            package={previewViewModel}
            mode="coachPreview"
          />
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

/**
 * The buyer preview's top bar. The preview is an iOS page sheet (below the status bar); Android opens it full screen,
 * under the status bar. OFFLINE-BAND-ROOT-M: a Modal draws from the window's top, over the offline band, so the bar
 * takes the window's top inset, not the screen area's (0 while the band shows).
 */
function PreviewBar({ styles, children }: { styles: ReturnType<typeof makeStyles>; children: React.ReactNode }) {
  const insets = useWindowInsets();
  const previewBarInset = {
    paddingTop: (Platform.OS === "ios" ? 0 : insets.top) + layout.statusBarGap,
  };
  return (
    <View style={[styles.topBar, previewBarInset]} testID="coach-package-preview-bar">
      {children}
    </View>
  );
}

const PRICE_LINE = 2;
const UNDER_FIELD = 8;
const ROWS_SETTLE_MS = 500;
const PART_GAP = 4;
const PART_SIDE = 3;
const PART_TEXT_MAX = 1.8;
/**
 * The width of one part of a "pick one" track: all in one row while the widest word fits its part, else two by two.
 * `widest` is that word's width at 14 pt, from the font.
 */
function partWidth(windowWidth: number, fontScale: number, parts: number, widest: number): number {
  const room = windowWidth - 2 * layout.gutter - 2 * PART_GAP - 2 * StyleSheet.hairlineWidth;
  const each = (inRow: number) => Math.floor((room - (inRow - 1) * PART_GAP) / inRow);
  return each(parts) >= widest * fontScale + 2 * PART_SIDE ? each(parts) : each(2);
}

/** What else can be done with the package (K4V3-A-06): a row on the sand, its arrow or its busy sign at the right. */
function ActionRow({ styles, label, text = label, line, lineTestID, busy = false, off = false, onPress }: {
  styles: ReturnType<typeof makeStyles>;
  /** What a screen reader says. */
  label: string;
  text?: string;
  line?: string;
  lineTestID?: string;
  busy?: boolean;
  off?: boolean;
  onPress: () => void;
}) {
  const { semanticColors } = useTheme();
  return (
    <TouchableOpacity
      style={[styles.row, busy && styles.primaryBtnDisabled]}
      onPress={onPress}
      disabled={busy || off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={line}
      accessibilityState={{ busy, disabled: busy || off }}
    >
      <View style={styles.rowWords}>
        <Text style={[styles.rowText, off && { color: semanticColors.textMuted }]}>{text}</Text>
        {line ? <Text style={styles.rowLine} testID={lineTestID}>{line}</Text> : null}
      </View>
      {busy ? <ActivityIndicator color={semanticColors.accent} /> : off ? null : (
        <Ionicons name="chevron-forward" size={18} color={colors.graphite} accessibilityElementsHidden importantForAccessibility="no" />
      )}
    </TouchableOpacity>
  );
}

function Label({
  children,
  semanticColors,
}: {
  children: React.ReactNode;
  semanticColors: SemanticTokens;
  tokens: Tokens;
}) {
  return (
    <Text
      style={{ ...typography.eyebrow, marginTop: 28, marginBottom: 10, color: semanticColors.accentText }}
    >
      {children}
    </Text>
  );
}

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) => {
  const small = { ...typography.bodySmall, color: colors.graphite };
  /** A white ground with a hairline edge: fields and tracks (12 pt corners), notices (16). */
  const white = {
    backgroundColor: semanticColors.bgSurface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: semanticColors.border,
  };
  const notice = {
    ...white,
    flexDirection: "row" as const,
    gap: 12,
    padding: 16,
    borderRadius: radius.card,
    borderLeftWidth: 3,
    borderLeftColor: gold[400],
  };
  const button = {
    minHeight: layout.buttonHeight,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: radius.button,
  };
  const line = { borderColor: semanticColors.border, borderBottomWidth: StyleSheet.hairlineWidth };
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: semanticColors.bgPrimary },
    above: {
      position: "absolute", left: 0, right: 0, top: -1000, height: 1000,
      backgroundColor: semanticColors.surface.masthead,
    },
    title: { ...mealStyles.title, color: semanticColors.textOnAccent },
    ground: { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.border },
    still: { gap: 16, marginTop: 24 },
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingBottom: 4,
      backgroundColor: semanticColors.surface.masthead,
    },
    backBtn: {
      width: layout.touchMin,
      height: layout.touchMin,
      justifyContent: "center",
      alignItems: "center",
    },
    topTitle: { ...typography.h3, fontSize: 22, lineHeight: 28, flexShrink: 1, textAlign: "center", color: semanticColors.textOnAccent },
    content: { paddingHorizontal: layout.gutter, paddingBottom: 60 },
    archivedBanner: { ...notice, marginTop: 24 },
    archivedText: { ...typography.bodySmall, flex: 1, color: semanticColors.textPrimary },
    lockNotice: { ...notice, marginTop: 24 },
    lockNoticeText: { ...typography.bodySmall, flex: 1, color: semanticColors.textPrimary },
    trialHelp: { ...small, marginTop: UNDER_FIELD },
    input: {
      ...white,
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: radius.input,
      fontFamily: typography.body.fontFamily,
      fontSize: 16,
      color: semanticColors.textPrimary,
    },
    inputMultiline: {
      minHeight: 96,
      textAlignVertical: "top",
    },
    trialDays: { marginTop: 12 },
    priceLine: { borderBottomWidth: PRICE_LINE, borderBottomColor: semanticColors.accent },
    price: {
      minHeight: 64,
      padding: 0,
      fontFamily: typography.display.fontFamily,
      fontVariant: ["lining-nums"],
      color: semanticColors.textPrimary,
    },
    segment: { ...white, flexDirection: "row", flexWrap: "wrap", gap: PART_GAP, padding: PART_GAP, borderRadius: radius.input },
    segmentItem: {
      minHeight: layout.touchMin,
      justifyContent: "center",
      borderRadius: radius.input - PART_GAP,
      alignItems: "center",
    },
    segmentItemActive: { backgroundColor: semanticColors.accent },
    segmentText: { ...small, fontFamily: typography.bodyMd.fontFamily, fontWeight: "500", textAlign: "center" },
    segmentTextActive: { color: semanticColors.textOnAccent },
    primaryBtn: { ...button, marginTop: 24, backgroundColor: semanticColors.accent },
    primaryBtnDisabled: { opacity: 0.6 },
    primaryBtnText: { ...typography.bodyMd, lineHeight: 22, textAlign: "center", color: semanticColors.textOnAccent },
    secondaryBtn: { ...button, marginTop: 12, borderWidth: 1, borderColor: semanticColors.accent },
    secondaryBtnText: { ...typography.bodyMd, lineHeight: 22, flexShrink: 1, textAlign: "center", color: semanticColors.accent },
    // The grey of the still rows: white with an edge it would look like an empty text box.
    checking: { backgroundColor: semanticColors.data.trackLight, borderColor: semanticColors.data.trackLight },
    rows: { ...line, marginTop: 28, borderBottomWidth: 0, borderTopWidth: StyleSheet.hairlineWidth },
    row: { ...line, minHeight: 60, flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 14 },
    rowWords: { flex: 1, gap: 2 },
    rowText: { ...typography.bodyMd, color: semanticColors.textPrimary },
    rowLine: small,
    errorText: { ...small, marginTop: 20, color: tokens.colors.error },
    resumedText: { ...small, marginTop: 20 },
    priceHelperText: { ...small, marginTop: UNDER_FIELD },
    weekly: { marginTop: 0, marginBottom: 10 },
    priceIssueText: { ...small, marginTop: UNDER_FIELD, color: tokens.colors.error },
  });
};
