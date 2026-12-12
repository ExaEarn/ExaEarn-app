import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useConnectivity } from "../context/ConnectivityContext";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import {
  guidelineArticles,
  guidelineCategories,
  guidelineFaqs,
  guidelineTutorials,
  popularGuidelineSearches,
  searchGuidelineArticles,
  type GuidelineArticle,
  type GuidelineCategoryId,
  type GuidelineTutorial,
} from "../services/tradingGuidelinesContent";
import {
  getGuidelineAnnouncements,
  getGuidelineArticle,
  getGuidelineArticles,
  getGuidelineCategories,
  getGuidelineFaqs,
  getGuidelineFeeSchedules,
  getMerchantGuidelineRequirements,
  searchGuidelines,
  selectAuthorizedPublishedContent,
  submitGuidelineAcknowledgment,
  submitGuidelineFeedback,
  type ApiGuidelineArticle,
  type ApiGuidelineAnnouncement,
  type ApiGuidelineCategory,
  type ApiGuidelineFaq,
  type ApiMerchantGuidelineRequirement,
  type ApiP2PFeeAndLimitSchedule,
} from "../services/tradingGuidelinesApi";
import { colors, fonts } from "../theme/colors";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenSupport?: () => void;
  onOpenP2P?: (mode?: "p2p" | "express" | "blockTrade") => void;
  onOpenKyc?: () => void;
  onOpenMerchantApplication?: () => void;
  onOpenSecurity?: () => void;
};

function HighlightedText({ text, query, style }: { text: string; query: string; style: object }) {
  const term = query.trim();
  if (!term) return <Text style={style}>{text}</Text>;
  const lowered = text.toLocaleLowerCase();
  const matchedTerm = [term, ...term.split(/\s+/)].find((candidate) =>
    lowered.includes(candidate.toLocaleLowerCase()),
  );
  const index = matchedTerm ? lowered.indexOf(matchedTerm.toLocaleLowerCase()) : -1;
  if (!matchedTerm || index < 0) return <Text style={style}>{text}</Text>;
  return (
    <Text style={style}>
      {text.slice(0, index)}
      <Text style={styles.highlight}>{text.slice(index, index + matchedTerm.length)}</Text>
      {text.slice(index + matchedTerm.length)}
    </Text>
  );
}

function CategoryChip({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected ? styles.chipSelected : null]}
    >
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{title}</Text>
    </AnimatedPressable>
  );
}

function ActionLink({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <AnimatedPressable accessibilityRole="button" onPress={onPress} style={styles.actionLink}>
      <Ionicons name={icon} size={16} color={colors.auric300} />
      <Text style={styles.actionLinkText}>{label}</Text>
      <Ionicons name="chevron-forward" size={14} color={colors.muted} />
    </AnimatedPressable>
  );
}

export default function TradingGuidelinesScreen({
  fontsReady,
  onBack,
  onOpenSupport,
  onOpenP2P,
  onOpenKyc,
  onOpenMerchantApplication,
  onOpenSecurity,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { language } = useLanguage();
  const connectivity = useConnectivity();
  const { request, requestPublic, sessionValidationState } = useAuth();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<GuidelineCategoryId | null>(null);
  const [articleId, setArticleId] = useState<string | null>(null);
  const [tutorialId, setTutorialId] = useState<string | null>(null);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [expandedFaq, setExpandedFaq] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, "yes" | "no">>({});
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const [acknowledgmentChecks, setAcknowledgmentChecks] = useState<Record<string, boolean>>({});
  const [acknowledgedArticles, setAcknowledgedArticles] = useState<Record<string, boolean>>({});
  const [acknowledgmentBusy, setAcknowledgmentBusy] = useState(false);
  const [acknowledgmentError, setAcknowledgmentError] = useState("");
  const [publishedCategories, setPublishedCategories] = useState<ApiGuidelineCategory[]>([]);
  const [remoteArticles, setRemoteArticles] = useState<ApiGuidelineArticle[]>([]);
  const [remoteFaqs, setRemoteFaqs] = useState<ApiGuidelineFaq[]>([]);
  const [remoteAnnouncements, setRemoteAnnouncements] = useState<ApiGuidelineAnnouncement[]>([]);
  const [remoteSearchResults, setRemoteSearchResults] = useState<ApiGuidelineArticle[]>([]);
  const [feeSchedules, setFeeSchedules] = useState<ApiP2PFeeAndLimitSchedule[]>([]);
  const [merchantRequirements, setMerchantRequirements] = useState<ApiMerchantGuidelineRequirement[]>([]);
  const [guidelinesApiState, setGuidelinesApiState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [guidelinesApiMessage, setGuidelinesApiMessage] = useState("");
  const [specificContentError, setSpecificContentError] = useState("");
  const [articleDetailError, setArticleDetailError] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    setGuidelinesApiState("loading");
    setGuidelinesApiMessage("");
    setPublishedCategories([]);
    setRemoteArticles([]);
    setRemoteFaqs([]);
    setRemoteAnnouncements([]);
    void Promise.allSettled([
      getGuidelineCategories(requestPublic, language.code),
      getGuidelineArticles(requestPublic, language.code),
      getGuidelineFaqs(requestPublic, language.code),
      getGuidelineAnnouncements(requestPublic, language.code),
    ]).then(([categoriesResult, articlesResult, faqsResult, announcementsResult]) => {
      if (!active) return;
      if (categoriesResult.status === "fulfilled") {
        setPublishedCategories(selectAuthorizedPublishedContent(categoriesResult.value.data, language.code));
      }
      if (articlesResult.status === "fulfilled") {
        setRemoteArticles(selectAuthorizedPublishedContent(articlesResult.value.data, language.code));
      }
      if (faqsResult.status === "fulfilled") {
        setRemoteFaqs(selectAuthorizedPublishedContent(faqsResult.value.data, language.code));
      }
      if (announcementsResult.status === "fulfilled") {
        setRemoteAnnouncements(selectAuthorizedPublishedContent(announcementsResult.value.data, language.code));
      }
      const failures = [categoriesResult, articlesResult, faqsResult, announcementsResult]
        .filter((result) => result.status === "rejected");
      setGuidelinesApiState(articlesResult.status === "fulfilled" ? "ready" : "unavailable");
      if (failures.length) {
        setGuidelinesApiMessage("Published guideline service is unavailable. Showing bundled educational content only; current fees, limits and mandatory acknowledgments cannot be confirmed.");
      } else if (articlesResult.status === "fulfilled" && articlesResult.value.data.length === 0) {
        setGuidelinesApiMessage("No published, authorized guideline articles are available for this language yet. Bundled educational content is not current platform policy.");
      }
    });
    return () => { active = false; };
  }, [language.code, requestPublic]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setRemoteSearchResults([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void searchGuidelines(requestPublic, query.trim(), language.code, selectedCategory)
        .then((response) => {
          if (active) {
            const authorized = selectAuthorizedPublishedContent(response.data, language.code);
            setRemoteSearchResults(authorized);
            setRemoteArticles((previous) => [
              ...authorized,
              ...previous.filter((item) => !authorized.some((record) => record.slug === item.slug)),
            ]);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setRemoteSearchResults([]);
            setGuidelinesApiMessage(error instanceof Error ? error.message : "Guideline search is unavailable.");
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [language.code, query, requestPublic, selectedCategory]);

  useEffect(() => {
    let active = true;
    setSpecificContentError("");
    if (selectedCategory === "fees-limits") {
      setFeeSchedules([]);
      void getGuidelineFeeSchedules(requestPublic, language.code)
        .then((response) => {
          if (active) setFeeSchedules(selectAuthorizedPublishedContent(response.data, language.code));
        })
        .catch((error: unknown) => {
          if (active) setSpecificContentError(error instanceof Error ? error.message : "The approved fee and limit schedule could not be loaded.");
        });
    } else if (selectedCategory === "merchants") {
      setMerchantRequirements([]);
      void getMerchantGuidelineRequirements(requestPublic, language.code)
        .then((response) => {
          if (active) setMerchantRequirements(selectAuthorizedPublishedContent(response.data, language.code));
        })
        .catch((error: unknown) => {
          if (active) setSpecificContentError(error instanceof Error ? error.message : "Approved merchant requirements could not be loaded.");
        });
    }
    return () => { active = false; };
  }, [language.code, requestPublic, selectedCategory]);

  const remoteGuidelineArticles = useMemo(() => remoteArticles.flatMap((item) => {
    const category = guidelineCategories.find((candidate) => candidate.id === item.categoryId);
    if (!category || !Array.isArray(item.sections)) return [];
    return [{
      id: `api:${item.slug}:${item.language}:${item.version}`,
      slug: item.slug,
      categoryId: category.id,
      title: item.title,
      summary: item.summary,
      updatedAt: item.lastUpdated?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      contentVersion: item.version,
      applicableModes: item.applicableModes.filter((mode): mode is "p2p" | "express" | "blockTrade" => mode === "p2p" || mode === "express" || mode === "blockTrade"),
      keywords: [],
      sections: item.sections,
      relatedIds: item.relatedArticleIds,
      acknowledgmentRequired: item.acknowledgmentRequired === true,
    }];
  }), [remoteArticles]);
  const allArticles = useMemo(() => {
    const remoteSlugs = new Set(remoteGuidelineArticles.map((item) => item.slug));
    return [...remoteGuidelineArticles, ...guidelineArticles.filter((item) => !remoteSlugs.has(item.slug))];
  }, [remoteGuidelineArticles]);
  const article = allArticles.find((item) => item.id === articleId) ?? null;
  const tutorial = guidelineTutorials.find((item) => item.id === tutorialId) ?? null;
  useEffect(() => {
    if (!article || selectedCategory === article.categoryId) return;
    let active = true;
    setSpecificContentError("");
    if (article.categoryId === "fees-limits") {
      setFeeSchedules([]);
      void getGuidelineFeeSchedules(requestPublic, language.code)
        .then((response) => {
          if (active) setFeeSchedules(selectAuthorizedPublishedContent(response.data, language.code));
        })
        .catch((error: unknown) => {
          if (active) setSpecificContentError(error instanceof Error ? error.message : "The approved fee and limit schedule could not be loaded.");
        });
    } else if (article.categoryId === "merchants") {
      setMerchantRequirements([]);
      void getMerchantGuidelineRequirements(requestPublic, language.code)
        .then((response) => {
          if (active) setMerchantRequirements(selectAuthorizedPublishedContent(response.data, language.code));
        })
        .catch((error: unknown) => {
          if (active) setSpecificContentError(error instanceof Error ? error.message : "Approved merchant requirements could not be loaded.");
        });
    }
    return () => { active = false; };
  }, [article, language.code, requestPublic, selectedCategory]);
  const displayCategories = guidelineCategories.map((item) => {
    const publishedCategory = publishedCategories.find((candidate) => candidate.id === item.id);
    return publishedCategory
      ? { ...item, title: publishedCategory.title, description: publishedCategory.description || item.description }
      : item;
  });
  const results = useMemo(() => {
    const bundled = searchGuidelineArticles(query, selectedCategory);
    const combined = [...remoteSearchResults.flatMap((remote) => remoteGuidelineArticles.filter((item) => item.slug === remote.slug)), ...bundled];
    return combined.filter((item, index) => combined.findIndex((other) => other.slug === item.slug) === index);
  }, [query, remoteGuidelineArticles, remoteSearchResults, selectedCategory]);
  const englishContent = language.code.toLowerCase().startsWith("en");
  const columns = width >= 980 ? 3 : width >= 620 ? 2 : 1;
  const cardBasis = columns === 3 ? "31.6%" : columns === 2 ? "48.5%" : "100%";

  const rememberSearch = (text: string) => {
    const value = text.trim();
    if (!value) return;
    setRecentSearches((previous) => [value, ...previous.filter((item) => item !== value)].slice(0, 5));
    setQuery(value);
    setSelectedCategory(null);
    setArticleId(null);
    setTutorialId(null);
  };

  const openArticle = (selected: GuidelineArticle) => {
    setArticleId(selected.id);
    setTutorialId(null);
    setArticleDetailError("");
    setAcknowledgmentError("");
    setFeedbackError("");
    if (selected.id.startsWith("api:")) {
      void getGuidelineArticle(requestPublic, selected.slug, language.code)
        .then((response) => {
          const authorized = selectAuthorizedPublishedContent([response.data], language.code);
          if (!authorized.length || !Array.isArray(response.data.sections)) {
            setArticleDetailError("This guideline is no longer published for the selected language.");
            return;
          }
          setRemoteArticles((previous) => [
            response.data,
            ...previous.filter((item) => item.slug !== response.data.slug),
          ]);
          setArticleId(`api:${response.data.slug}:${response.data.language}:${response.data.version}`);
        })
        .catch((error: unknown) => {
          setArticleDetailError(error instanceof Error ? error.message : "This guideline could not be loaded.");
        });
    }
  };

  const handleFeedback = async (selected: GuidelineArticle, helpful: boolean) => {
    setFeedbackError("");
    if (selected.id.startsWith("api:")) {
      if (sessionValidationState !== "verified") {
        setFeedbackError("Sign in and verify your session to submit feedback on this published guideline.");
        return;
      }
      setFeedbackBusy(true);
      try {
        await submitGuidelineFeedback(request, {
          slug: selected.slug,
          language: language.code,
          version: selected.contentVersion,
          helpful,
        });
        setFeedback((previous) => ({ ...previous, [selected.id]: helpful ? "yes" : "no" }));
      } catch (error) {
        setFeedbackError(error instanceof Error ? error.message : "Feedback could not be submitted.");
      } finally {
        setFeedbackBusy(false);
      }
      return;
    }
    setFeedback((previous) => ({ ...previous, [selected.id]: helpful ? "yes" : "no" }));
  };

  const handleAcknowledgment = async (selected: GuidelineArticle) => {
    setAcknowledgmentError("");
    if (sessionValidationState !== "verified") {
      setAcknowledgmentError("Sign in and verify your session before acknowledging this published guideline.");
      return;
    }
    if (!acknowledgmentChecks[selected.id]) {
      setAcknowledgmentError("Review the current version and check the box before submitting your acknowledgment.");
      return;
    }
    setAcknowledgmentBusy(true);
    try {
      await submitGuidelineAcknowledgment(request, {
        slug: selected.slug,
        language: language.code,
        version: selected.contentVersion,
        accepted: true,
      });
      setAcknowledgedArticles((previous) => ({ ...previous, [selected.id]: true }));
    } catch (error) {
      setAcknowledgmentError(error instanceof Error ? error.message : "Your acknowledgment could not be recorded.");
    } finally {
      setAcknowledgmentBusy(false);
    }
  };

  const openTutorial = (selected: GuidelineTutorial) => {
    setTutorialId(selected.id);
    setTutorialStep(0);
    setArticleId(null);
  };

  const formatDate = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(language.code, { dateStyle: "medium" }).format(date);
  };

  const renderArticleRow = (item: GuidelineArticle) => {
    const itemCategory = guidelineCategories.find((candidate) => candidate.id === item.categoryId);
    return (
      <AnimatedPressable
        key={item.id}
        accessibilityRole="button"
        onPress={() => openArticle(item)}
        style={styles.articleRow}
      >
        <View style={styles.articleIcon}>
          <Ionicons
            name={(itemCategory?.icon ?? "document-text-outline") as keyof typeof Ionicons.glyphMap}
            size={18}
            color={colors.auric300}
          />
        </View>
        <View style={styles.articleCopy}>
          <Text style={styles.articleCategory}>{itemCategory?.title ?? "Guidelines"}</Text>
          <HighlightedText text={item.title} query={query} style={styles.articleTitle} />
          <HighlightedText text={item.summary} query={query} style={styles.articleSummary} />
        </View>
        <Ionicons name="chevron-forward" size={17} color={colors.muted} />
      </AnimatedPressable>
    );
  };

  const faqItems = remoteFaqs.length
    ? remoteFaqs.map((item) => ({ id: item.slug, question: item.payload.question, answer: item.payload.answer }))
    : guidelineFaqs;
  const activeAnnouncement = remoteAnnouncements[0];
  const renderFaqs = () => (
    <View style={styles.section}>
      <View style={styles.sectionHeadingRow}>
        <Text style={styles.sectionTitle}>Frequently asked questions</Text>
        <Text style={styles.sectionMeta}>{faqItems.length} answers</Text>
      </View>
      {faqItems.map((faq) => {
        const expanded = expandedFaq === faq.id;
        return (
          <AnimatedPressable
            key={faq.id}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpandedFaq(expanded ? null : faq.id)}
            style={styles.faqRow}
          >
            <View style={styles.faqQuestionRow}>
              <Text style={styles.faqQuestion}>{faq.question}</Text>
              <Ionicons name={expanded ? "remove" : "add"} size={17} color={colors.auric300} />
            </View>
            {expanded ? <Text style={styles.bodyText}>{faq.answer}</Text> : null}
          </AnimatedPressable>
        );
      })}
    </View>
  );

  const renderArticle = (selected: GuidelineArticle) => {
    const related = selected.relatedIds
      .map((id) => allArticles.find((candidate) => candidate.id === id || candidate.slug === id))
      .filter((candidate): candidate is GuidelineArticle => Boolean(candidate))
      .slice(0, 3);
    const selectedCategory = guidelineCategories.find((item) => item.id === selected.categoryId);
    const isApiPublished = selected.id.startsWith("api:");
    return (
      <View style={styles.articleDetail}>
        {articleDetailError ? (
          <View style={styles.offlineNotice}>
            <Ionicons name="alert-circle-outline" size={17} color={colors.statusWarning} />
            <Text style={styles.offlineText}>{articleDetailError}</Text>
          </View>
        ) : null}
        <AnimatedPressable onPress={() => setArticleId(null)} style={styles.inlineBack}>
          <Ionicons name="chevron-back" size={16} color={colors.auric300} />
          <Text style={styles.inlineBackText}>All guidelines</Text>
        </AnimatedPressable>
        <Text style={styles.eyebrow}>{selectedCategory?.title ?? "Trading Guidelines"}</Text>
        <Text accessibilityRole="header" style={styles.detailTitle}>{selected.title}</Text>
        <Text style={styles.detailSummary}>{selected.summary}</Text>
        <View style={styles.articleMeta}>
          <Text style={styles.metaText}>{isApiPublished ? "Published guideline" : "Education"} · updated {formatDate(selected.updatedAt)}</Text>
          <Text style={styles.metaText}>{selected.contentVersion}</Text>
        </View>
        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={18} color={colors.statusConnectivity} />
          <Text style={styles.disclaimerText}>
            {isApiPublished
              ? "This version was published and independently authorized. Follow the live order and account instructions for transaction-specific terms."
              : "Educational overview only. It is not a binding agreement or an approved statement of current fees, limits or eligibility. Follow the active order and account instructions."}
          </Text>
        </View>
        {selected.sections.map((section, index) => (
          <View key={`${selected.id}-${section.heading}`} style={styles.contentSection}>
            <Text style={styles.contentHeading}>{section.heading}</Text>
            {section.paragraphs?.map((paragraph, paragraphIndex) => (
              <Text key={`${index}-p-${paragraphIndex}`} style={styles.bodyText}>{paragraph}</Text>
            ))}
            {section.steps ? (
              <View style={styles.stepsList}>
                {section.steps.map((step, stepIndex) => (
                  <View key={`${index}-s-${stepIndex}`} style={styles.stepRow}>
                    <View style={styles.stepNumber}><Text style={styles.stepNumberText}>{stepIndex + 1}</Text></View>
                    <Text style={styles.stepText}>{step}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {section.warning ? (
              <View style={styles.warningPanel}>
                <Ionicons name="warning-outline" size={18} color={colors.statusError} />
                <Text style={styles.warningText}>{section.warning}</Text>
              </View>
            ) : null}
          </View>
        ))}
        {selected.acknowledgmentRequired && isApiPublished ? (
          <View style={styles.acknowledgmentPanel}>
            <Text style={styles.feedbackTitle}>Required acknowledgment · version {selected.contentVersion}</Text>
            {acknowledgedArticles[selected.id] ? (
              <Text style={styles.feedbackNote}>Your acknowledgment for this exact version was recorded by the service.</Text>
            ) : (
              <>
                <AnimatedPressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: acknowledgmentChecks[selected.id] === true }}
                  onPress={() => setAcknowledgmentChecks((previous) => ({
                    ...previous,
                    [selected.id]: !previous[selected.id],
                  }))}
                  style={styles.acknowledgmentCheck}
                >
                  <Ionicons
                    name={acknowledgmentChecks[selected.id] ? "checkbox" : "square-outline"}
                    size={20}
                    color={colors.auric300}
                  />
                  <Text style={styles.bodyText}>I have read and understand this version of the guideline.</Text>
                </AnimatedPressable>
                {sessionValidationState !== "verified" ? (
                  <Text style={styles.feedbackNote}>Sign in and verify your session to record this acknowledgment.</Text>
                ) : null}
                <AnimatedPressable
                  accessibilityRole="button"
                  disabled={acknowledgmentBusy || !acknowledgmentChecks[selected.id]}
                  onPress={() => { void handleAcknowledgment(selected); }}
                  style={[styles.primaryButton, (acknowledgmentBusy || !acknowledgmentChecks[selected.id]) ? styles.disabled : null]}
                >
                  <Text style={styles.primaryButtonText}>{acknowledgmentBusy ? "Submitting…" : "Submit acknowledgment"}</Text>
                </AnimatedPressable>
                {acknowledgmentError ? <Text style={styles.errorText}>{acknowledgmentError}</Text> : null}
              </>
            )}
          </View>
        ) : null}
        <View style={styles.feedbackPanel}>
          <Text style={styles.feedbackTitle}>Was this guide helpful?</Text>
          {feedback[selected.id] ? (
            <Text style={styles.feedbackNote}>{isApiPublished ? "Thanks. Your feedback was submitted." : "Thanks. Feedback is stored only for this screen session."}</Text>
          ) : (
            <View style={styles.feedbackButtons}>
              <AnimatedPressable disabled={feedbackBusy} onPress={() => { void handleFeedback(selected, true); }} style={styles.feedbackButton}>
                <Ionicons name="thumbs-up-outline" size={16} color={colors.auric300} />
                <Text style={styles.feedbackButtonText}>Yes</Text>
              </AnimatedPressable>
              <AnimatedPressable disabled={feedbackBusy} onPress={() => { void handleFeedback(selected, false); }} style={styles.feedbackButton}>
                <Ionicons name="thumbs-down-outline" size={16} color={colors.muted} />
                <Text style={styles.feedbackButtonText}>Not yet</Text>
              </AnimatedPressable>
            </View>
          )}
          {isApiPublished && sessionValidationState !== "verified" && !feedback[selected.id] ? (
            <Text style={styles.feedbackNote}>Sign in and verify your session to submit feedback.</Text>
          ) : null}
          {feedbackError ? <Text style={styles.errorText}>{feedbackError}</Text> : null}
        </View>
        {selected.categoryId === "fees-limits" ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Approved fee and limit schedule</Text>
            {specificContentError ? <Text style={styles.errorText}>{specificContentError}</Text> : null}
            {feeSchedules.length ? feeSchedules.map((schedule) => (
              <View key={schedule.id} style={styles.contentSection}>
                <Text style={styles.contentHeading}>{schedule.title}</Text>
                <Text style={styles.metaText}>
                  Modes: {schedule.applicableModes.length ? schedule.applicableModes.join(", ") : "not restricted in this record"} · Jurisdictions: {schedule.jurisdictions.length ? schedule.jurisdictions.join(", ") : "not restricted in this record"}
                </Text>
                {schedule.payload.fees?.map((fee, index) => (
                  <Text key={`fee-${index}`} style={styles.bodyText}>{fee.name}: {fee.amount} {fee.currency} · {fee.basis}</Text>
                ))}
                {schedule.payload.limits?.map((limit, index) => (
                  <Text key={`limit-${index}`} style={styles.bodyText}>
                    {limit.name}: {limit.minimum ?? "Not specified"}–{limit.maximum ?? "Not specified"} {limit.currency}
                  </Text>
                ))}
              </View>
            )) : (
              <Text style={styles.bodyText}>No currently published, authorized schedule is available. Use the amount and fees shown in the live order; do not infer a fee or limit from this educational guide.</Text>
            )}
          </View>
        ) : null}
        {selected.categoryId === "merchants" ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Published merchant requirements</Text>
            {specificContentError ? <Text style={styles.errorText}>{specificContentError}</Text> : null}
            {merchantRequirements.length ? merchantRequirements.flatMap((record) => [
              <View key={`${record.id}-context`} style={styles.contentSection}>
                <Text style={styles.contentHeading}>{record.title}</Text>
                <Text style={styles.metaText}>
                  Merchant categories: {record.merchantCategories.length ? record.merchantCategories.join(", ") : "not restricted in this record"} · Jurisdictions: {record.jurisdictions.length ? record.jurisdictions.join(", ") : "not restricted in this record"}
                </Text>
              </View>,
              ...record.payload.requirements.map((requirement, index) => (
              <View key={`${record.id}-${index}`} style={styles.contentSection}>
                <Text style={styles.contentHeading}>{requirement.title}</Text>
                <Text style={styles.bodyText}>{requirement.description}</Text>
              </View>
              )),
            ]) : (
              <Text style={styles.bodyText}>No currently published, authorized merchant requirements are available for this language.</Text>
            )}
          </View>
        ) : null}
        {related.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Related guides</Text>
            {related.map(renderArticleRow)}
          </View>
        ) : null}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Need help with an order?</Text>
          {onOpenP2P ? <ActionLink label="Open P2P and orders" icon="people-outline" onPress={onOpenP2P} /> : null}
          {selected.id === "identity-and-payment-methods" && onOpenKyc ? <ActionLink label="Open identity verification" icon="shield-checkmark-outline" onPress={onOpenKyc} /> : null}
          {onOpenSupport ? <ActionLink label="Contact Support" icon="help-circle-outline" onPress={onOpenSupport} /> : null}
        </View>
      </View>
    );
  };

  const renderTutorial = (selected: GuidelineTutorial) => {
    const completed = tutorialStep >= selected.steps.length;
    return (
      <View style={styles.tutorialPanel}>
        <AnimatedPressable onPress={() => setTutorialId(null)} style={styles.inlineBack}>
          <Ionicons name="chevron-back" size={16} color={colors.auric300} />
          <Text style={styles.inlineBackText}>All guides</Text>
        </AnimatedPressable>
        <Text style={styles.eyebrow}>Interactive tutorial · no transaction is created</Text>
        <Text accessibilityRole="header" style={styles.detailTitle}>{selected.title}</Text>
        <Text style={styles.detailSummary}>{selected.description}</Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, (tutorialStep / selected.steps.length) * 100)}%` }]} />
        </View>
        <Text style={styles.sectionMeta}>{completed ? "Tutorial complete" : `Step ${tutorialStep + 1} of ${selected.steps.length}`}</Text>
        {selected.steps.map((step, index) => (
          <View key={`${selected.id}-${index}`} style={[styles.tutorialStep, index < tutorialStep ? styles.tutorialStepDone : null]}>
            <View style={[styles.stepNumber, index < tutorialStep ? styles.stepNumberDone : null]}>
              <Text style={styles.stepNumberText}>{index < tutorialStep ? "✓" : index + 1}</Text>
            </View>
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
        <View style={styles.buttonRow}>
          <AnimatedPressable
            disabled={tutorialStep === 0}
            onPress={() => setTutorialStep((value) => Math.max(0, value - 1))}
            style={[styles.secondaryButton, tutorialStep === 0 ? styles.disabled : null]}
          >
            <Text style={styles.secondaryButtonText}>Previous</Text>
          </AnimatedPressable>
          {!completed ? (
            <AnimatedPressable onPress={() => setTutorialStep((value) => Math.min(selected.steps.length, value + 1))} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{tutorialStep === selected.steps.length - 1 ? "Finish" : "Next step"}</Text>
            </AnimatedPressable>
          ) : null}
        </View>
        {completed && selected.action === "merchant" && onOpenMerchantApplication ? (
          <ActionLink label={selected.actionLabel ?? "Open merchant application"} icon="storefront-outline" onPress={onOpenMerchantApplication} />
        ) : null}
        {completed && selected.action === "p2p" && onOpenP2P ? (
          <ActionLink label={selected.actionLabel ?? "Open P2P"} icon="people-outline" onPress={() => onOpenP2P(selected.mode)} />
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.fill, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <AnimatedPressable accessibilityLabel="Back" onPress={onBack} style={styles.headerButton}>
          <Ionicons name="chevron-back" size={20} color={colors.violetText} />
        </AnimatedPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Trading Guidelines</Text>
          <Text style={styles.headerSubtitle}>Trade carefully. Protect your account.</Text>
        </View>
        {onOpenSupport ? (
          <AnimatedPressable accessibilityLabel="Contact support" onPress={onOpenSupport} style={styles.headerButton}>
            <Ionicons name="help-circle-outline" size={20} color={colors.auric300} />
          </AnimatedPressable>
        ) : null}
      </View>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) }]}
        keyboardShouldPersistTaps="handled"
      >
        {connectivity.state === "OFFLINE" ? (
          <View style={styles.offlineNotice}>
            <Ionicons name="cloud-offline-outline" size={17} color={colors.statusWarning} />
            <Text style={styles.offlineText}>Offline educational copy may be out of date. It cannot confirm live rules or authorize a trade.</Text>
          </View>
        ) : null}
        {!englishContent ? (
          <View style={styles.offlineNotice}>
            <Ionicons name="language-outline" size={17} color={colors.statusWarning} />
            <Text style={styles.offlineText}>Reviewed translations are not connected yet. Showing English educational content; no partial financial or legal translation is presented as final.</Text>
          </View>
        ) : null}
        {guidelinesApiState === "loading" ? (
          <View style={styles.offlineNotice}>
            <Ionicons name="sync-outline" size={17} color={colors.statusConnectivity} />
            <Text style={styles.offlineText}>Checking published, authorized guideline content…</Text>
          </View>
        ) : null}
        {guidelinesApiMessage ? (
          <View style={styles.offlineNotice}>
            <Ionicons name="alert-circle-outline" size={17} color={colors.statusWarning} />
            <Text style={styles.offlineText}>{guidelinesApiMessage}</Text>
          </View>
        ) : null}
        <View style={styles.disclaimer}>
          <Ionicons name="shield-checkmark-outline" size={19} color={colors.statusConnectivity} />
          <View style={styles.disclaimerCopy}>
            <Text style={styles.disclaimerTitle}>Published policies and educational guides</Text>
            <Text style={styles.disclaimerText}>Official content is shown only after publication and independent authorization. Bundled educational copy is not current policy, a fee schedule, or an eligibility promise.</Text>
          </View>
        </View>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput
            accessibilityLabel="Search trading guidelines"
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setSelectedCategory(null);
              setArticleId(null);
            }}
            onSubmitEditing={() => rememberSearch(query)}
            placeholder="Search payments, escrow, appeals..."
            placeholderTextColor="rgba(245,240,255,0.42)"
            returnKeyType="search"
            style={styles.searchInput}
          />
          {query ? (
            <AnimatedPressable accessibilityLabel="Clear search" onPress={() => setQuery("")} style={styles.clearButton}>
              <Ionicons name="close-circle" size={17} color={colors.muted} />
            </AnimatedPressable>
          ) : null}
        </View>

        {article ? renderArticle(article) : tutorial ? renderTutorial(tutorial) : query.trim() ? (
          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionTitle}>Search results</Text>
              <Text style={styles.sectionMeta}>{results.length} guides</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              <CategoryChip title="All" selected={!selectedCategory} onPress={() => setSelectedCategory(null)} />
              {displayCategories.map((item) => (
                <CategoryChip key={item.id} title={item.title} selected={selectedCategory === item.id} onPress={() => setSelectedCategory(item.id)} />
              ))}
            </ScrollView>
            {results.map(renderArticleRow)}
            {selectedCategory === "faqs" ? renderFaqs() : null}
            {results.length === 0 && selectedCategory !== "faqs" ? (
              <View style={styles.emptyPanel}>
                <Ionicons name="search-outline" size={23} color={colors.muted} />
                <Text style={styles.emptyTitle}>No guides found</Text>
                <Text style={styles.bodyText}>Try a broader term or contact Support for help with a specific order.</Text>
                {onOpenSupport ? <ActionLink label="Contact Support" icon="help-circle-outline" onPress={onOpenSupport} /> : null}
              </View>
            ) : null}
          </View>
        ) : selectedCategory ? (
          <View style={styles.section}>
            <AnimatedPressable onPress={() => setSelectedCategory(null)} style={styles.inlineBack}>
              <Ionicons name="chevron-back" size={16} color={colors.auric300} />
              <Text style={styles.inlineBackText}>All categories</Text>
            </AnimatedPressable>
            <Text style={styles.detailTitle}>{displayCategories.find((item) => item.id === selectedCategory)?.title}</Text>
            <Text style={styles.detailSummary}>{displayCategories.find((item) => item.id === selectedCategory)?.description}</Text>
            {results.map(renderArticleRow)}
            {selectedCategory === "faqs" ? renderFaqs() : null}
            {selectedCategory === "fees-limits" ? (
              <View style={styles.contentSection}>
                <Text style={styles.contentHeading}>Approved fee and limit schedule</Text>
                {specificContentError ? <Text style={styles.errorText}>{specificContentError}</Text> : null}
                {feeSchedules.length ? feeSchedules.map((schedule) => (
                  <View key={schedule.id} style={styles.contentSection}>
                    <Text style={styles.contentHeading}>{schedule.title}</Text>
                    <Text style={styles.metaText}>
                      Modes: {schedule.applicableModes.length ? schedule.applicableModes.join(", ") : "not restricted in this record"} · Jurisdictions: {schedule.jurisdictions.length ? schedule.jurisdictions.join(", ") : "not restricted in this record"}
                    </Text>
                    {schedule.payload.fees?.map((fee, index) => (
                      <Text key={`fee-${index}`} style={styles.bodyText}>{fee.name}: {fee.amount} {fee.currency} · {fee.basis}</Text>
                    ))}
                    {schedule.payload.limits?.map((limit, index) => (
                      <Text key={`limit-${index}`} style={styles.bodyText}>
                        {limit.name}: {limit.minimum ?? "Not specified"}–{limit.maximum ?? "Not specified"} {limit.currency}
                      </Text>
                    ))}
                  </View>
                )) : <Text style={styles.bodyText}>No currently published, authorized fee or limit schedule is available for this language.</Text>}
              </View>
            ) : null}
            {selectedCategory === "merchants" ? (
              <View style={styles.contentSection}>
                <Text style={styles.contentHeading}>Published merchant requirements</Text>
                {specificContentError ? <Text style={styles.errorText}>{specificContentError}</Text> : null}
                {merchantRequirements.length ? merchantRequirements.flatMap((record) => [
                  <View key={`${record.id}-context`} style={styles.contentSection}>
                    <Text style={styles.contentHeading}>{record.title}</Text>
                    <Text style={styles.metaText}>
                      Merchant categories: {record.merchantCategories.length ? record.merchantCategories.join(", ") : "not restricted in this record"} · Jurisdictions: {record.jurisdictions.length ? record.jurisdictions.join(", ") : "not restricted in this record"}
                    </Text>
                  </View>,
                  ...record.payload.requirements.map((requirement, index) => (
                  <View key={`${record.id}-${index}`} style={styles.contentSection}>
                    <Text style={styles.contentHeading}>{requirement.title}</Text>
                    <Text style={styles.bodyText}>{requirement.description}</Text>
                  </View>
                  )),
                ]) : <Text style={styles.bodyText}>No currently published, authorized merchant requirements are available for this language.</Text>}
              </View>
            ) : null}
          </View>
        ) : (
          <>
            <View style={styles.featuredPanel}>
              <View style={styles.featuredIcon}><Ionicons name="shield-checkmark-outline" size={23} color={colors.auric300} /></View>
              <View style={styles.featuredCopy}>
                <Text style={styles.featuredEyebrow}>{activeAnnouncement ? "Published announcement" : "Featured safety reminder"}</Text>
                <Text style={styles.featuredTitle}>{activeAnnouncement?.title ?? "Verify payment in your own account"}</Text>
                <Text style={styles.featuredText}>{activeAnnouncement?.payload.body ?? "Screenshots and messages are not proof that funds arrived. Never release crypto before independent verification."}</Text>
                {activeAnnouncement?.payload.relatedArticleId && allArticles.some((item) => item.slug === activeAnnouncement.payload.relatedArticleId) ? (
                  <AnimatedPressable onPress={() => {
                    const relatedArticle = allArticles.find((item) => item.slug === activeAnnouncement.payload.relatedArticleId);
                    if (relatedArticle) openArticle(relatedArticle);
                  }} style={styles.featuredLink}>
                    <Text style={styles.featuredLinkText}>Read the related guideline</Text>
                    <Ionicons name="arrow-forward" size={14} color={colors.auric300} />
                  </AnimatedPressable>
                ) : null}
              </View>
            </View>
            <View style={styles.section}>
              <View style={styles.sectionHeadingRow}>
                <Text style={styles.sectionTitle}>Popular searches</Text>
                <Text style={styles.sectionMeta}>Find an answer</Text>
              </View>
              <View style={styles.popularWrap}>
                {popularGuidelineSearches.map((item) => (
                  <CategoryChip key={item} title={item} selected={false} onPress={() => rememberSearch(item)} />
                ))}
              </View>
              {recentSearches.length ? (
                <View style={styles.recentSearches}>
                  <Text style={styles.sectionMeta}>Recent</Text>
                  {recentSearches.map((item) => (
                    <AnimatedPressable key={item} onPress={() => rememberSearch(item)} style={styles.recentSearch}>
                      <Ionicons name="time-outline" size={14} color={colors.muted} />
                      <Text style={styles.recentSearchText}>{item}</Text>
                    </AnimatedPressable>
                  ))}
                </View>
              ) : null}
            </View>
            <View style={styles.section}>
              <View style={styles.sectionHeadingRow}>
                <Text style={styles.sectionTitle}>Guideline categories</Text>
                <Text style={styles.sectionMeta}>{displayCategories.length} topics</Text>
              </View>
              <View style={styles.categoryGrid}>
                {displayCategories.map((item) => (
                  <AnimatedPressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => {
                      setSelectedCategory(item.id);
                      setQuery("");
                    }}
                    style={[styles.categoryCard, { flexBasis: cardBasis }]}
                  >
                    <View style={styles.categoryIcon}>
                      <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={18} color={colors.auric300} />
                    </View>
                    <Text style={styles.categoryTitle}>{item.title}</Text>
                    <Text style={styles.categoryDescription}>{item.description}</Text>
                  </AnimatedPressable>
                ))}
              </View>
            </View>
            <View style={styles.section}>
              <View style={styles.sectionHeadingRow}>
                <Text style={styles.sectionTitle}>Recently updated</Text>
                <Text style={styles.sectionMeta}>Educational guides</Text>
              </View>
              {[...remoteGuidelineArticles, ...guidelineArticles.filter((item) => !remoteGuidelineArticles.some((remote) => remote.slug === item.slug))].slice(0, 4).map(renderArticleRow)}
            </View>
            <View style={styles.section}>
              <View style={styles.sectionHeadingRow}>
                <Text style={styles.sectionTitle}>Interactive tutorials</Text>
                <Text style={styles.sectionMeta}>No transactions created</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tutorialRow}>
                {guidelineTutorials.map((item) => (
                  <AnimatedPressable key={item.id} onPress={() => openTutorial(item)} style={styles.tutorialCard}>
                    <Ionicons name="play-circle-outline" size={20} color={colors.auric300} />
                    <Text style={styles.tutorialTitle}>{item.title}</Text>
                    <Text style={styles.tutorialDescription}>{item.description}</Text>
                  </AnimatedPressable>
                ))}
              </ScrollView>
            </View>
            {onOpenP2P || onOpenMerchantApplication || onOpenSecurity || onOpenSupport ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Quick actions</Text>
                {onOpenP2P ? <ActionLink label="Open P2P marketplace and orders" icon="people-outline" onPress={onOpenP2P} /> : null}
                {onOpenMerchantApplication ? <ActionLink label="Merchant application" icon="storefront-outline" onPress={onOpenMerchantApplication} /> : null}
                {onOpenSecurity ? <ActionLink label="Account security" icon="lock-closed-outline" onPress={onOpenSecurity} /> : null}
                {onOpenSupport ? <ActionLink label="Help & Support" icon="help-circle-outline" onPress={onOpenSupport} /> : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic950 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)", backgroundColor: colors.cosmic900 },
  headerButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 17 },
  headerSubtitle: { marginTop: 2, color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  content: { width: "100%", maxWidth: 1000, alignSelf: "center", paddingHorizontal: 14, paddingTop: 12, gap: 12 },
  disclaimer: { flexDirection: "row", alignItems: "flex-start", gap: 9, borderRadius: 13, borderWidth: 1, borderColor: "rgba(101,169,238,0.2)", backgroundColor: "rgba(101,169,238,0.07)", padding: 11 },
  disclaimerCopy: { flex: 1 },
  disclaimerTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  disclaimerText: { flex: 1, color: colors.muted, fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  offlineNotice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 10, borderRadius: 12, backgroundColor: "rgba(231,173,79,0.1)" },
  offlineText: { flex: 1, color: colors.statusWarning, fontFamily: fonts.medium, fontSize: 10, lineHeight: 15 },
  searchBox: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 10, color: colors.violetText, fontFamily: fonts.body, fontSize: 12, outlineStyle: "none" } as object,
  clearButton: { padding: 4 },
  featuredPanel: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: "rgba(244,207,126,0.2)", backgroundColor: "rgba(234,185,95,0.07)" },
  featuredIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: "rgba(234,185,95,0.1)" },
  featuredCopy: { flex: 1, minWidth: 0 },
  featuredEyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 0.7, textTransform: "uppercase" },
  featuredTitle: { marginTop: 4, color: colors.violetText, fontFamily: fonts.display, fontSize: 15 },
  featuredText: { marginTop: 5, color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  featuredLink: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 9 },
  featuredLinkText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  section: { gap: 8 },
  sectionHeadingRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 2 },
  sectionTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 15 },
  sectionMeta: { color: colors.muted, fontFamily: fonts.body, fontSize: 9 },
  popularWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  chipSelected: { borderColor: "rgba(244,207,126,0.44)", backgroundColor: "rgba(234,185,95,0.12)" },
  chipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 9 },
  chipTextSelected: { color: colors.auric300, fontFamily: fonts.semibold },
  chipsRow: { flexDirection: "row", gap: 7, paddingVertical: 3 },
  recentSearches: { gap: 7, marginTop: 4 },
  recentSearch: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 4 },
  recentSearchText: { color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  categoryCard: { minHeight: 105, padding: 11, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.025)" },
  categoryIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "rgba(234,185,95,0.09)" },
  categoryTitle: { marginTop: 8, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  categoryDescription: { marginTop: 3, color: colors.muted, fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  articleRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", backgroundColor: "rgba(255,255,255,0.025)" },
  articleIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(111,143,175,0.12)" },
  articleCopy: { flex: 1, minWidth: 0 },
  articleCategory: { color: colors.statusConnectivity, fontFamily: fonts.semibold, fontSize: 8, textTransform: "uppercase", letterSpacing: 0.4 },
  articleTitle: { marginTop: 2, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11, lineHeight: 16 },
  articleSummary: { marginTop: 2, color: colors.muted, fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  highlight: { color: colors.auric300, backgroundColor: "rgba(234,185,95,0.17)" },
  tutorialRow: { gap: 8, paddingVertical: 2 },
  tutorialCard: { width: 190, minHeight: 98, padding: 11, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.025)" },
  tutorialTitle: { marginTop: 7, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 10 },
  tutorialDescription: { marginTop: 4, color: colors.muted, fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  actionLink: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", backgroundColor: "rgba(255,255,255,0.025)" },
  actionLinkText: { flex: 1, color: colors.violetText, fontFamily: fonts.medium, fontSize: 10 },
  articleDetail: { gap: 11 },
  inlineBack: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 3, paddingVertical: 4 },
  inlineBackText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  eyebrow: { color: colors.statusConnectivity, fontFamily: fonts.semibold, fontSize: 9, textTransform: "uppercase", letterSpacing: 0.8 },
  detailTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 21, lineHeight: 28 },
  detailSummary: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  articleMeta: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" },
  metaText: { color: colors.muted, fontFamily: fonts.body, fontSize: 9 },
  contentSection: { gap: 8, paddingTop: 5 },
  contentHeading: { color: colors.violetText, fontFamily: fonts.display, fontSize: 14 },
  bodyText: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  stepsList: { gap: 8, paddingTop: 2 },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  stepNumber: { width: 23, height: 23, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "rgba(234,185,95,0.15)" },
  stepNumberText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  stepText: { flex: 1, paddingTop: 2, color: colors.violetText, fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  warningPanel: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: "rgba(239,90,103,0.18)", backgroundColor: "rgba(239,90,103,0.07)" },
  warningText: { flex: 1, color: colors.violetText, fontFamily: fonts.medium, fontSize: 10, lineHeight: 15 },
  feedbackPanel: { gap: 8, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", backgroundColor: "rgba(255,255,255,0.025)" },
  acknowledgmentPanel: { gap: 9, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(244,207,126,0.28)", backgroundColor: "rgba(234,185,95,0.07)" },
  acknowledgmentCheck: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingVertical: 5 },
  errorText: { color: colors.statusError, fontFamily: fonts.medium, fontSize: 10, lineHeight: 15 },
  feedbackTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  feedbackButtons: { flexDirection: "row", gap: 8 },
  feedbackButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  feedbackButtonText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 9 },
  feedbackNote: { color: colors.muted, fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  faqRow: { gap: 8, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", backgroundColor: "rgba(255,255,255,0.025)" },
  faqQuestionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  faqQuestion: { flex: 1, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11, lineHeight: 16 },
  emptyPanel: { alignItems: "center", gap: 8, padding: 18, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", backgroundColor: "rgba(255,255,255,0.025)" },
  emptyTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  tutorialPanel: { gap: 10 },
  progressTrack: { height: 5, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.09)" },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: colors.auric300 },
  tutorialStep: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 9, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.025)" },
  tutorialStepDone: { backgroundColor: "rgba(82,183,136,0.08)" },
  stepNumberDone: { backgroundColor: "rgba(82,183,136,0.18)" },
  buttonRow: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 },
  primaryButton: { minWidth: 110, minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 13, borderRadius: 11, backgroundColor: colors.auric300 },
  primaryButtonText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 10 },
  secondaryButton: { minWidth: 90, minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  secondaryButtonText: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 10 },
  disabled: { opacity: 0.45 },
});
