import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";
import {
  applyExaSkillsOpportunity,
  completeExaSkillsLesson,
  enrollExaSkillsCourse,
  ExaSkillsCourse,
  ExaSkillsHome,
  ExaSkillsQuestion,
  fetchExaSkillsCourse,
  fetchExaSkillsHome,
  purchaseExaSkillsCourse,
  submitExaSkillsAssessment,
  submitExaSkillsChallenge,
  submitExaSkillsInstructorApplication,
} from "../services/exaSkillsApi";

type Props = { fontsReady: boolean; onBack: () => void };
type Screen = "home" | "course" | "instructor" | "instructorDashboard" | "challenge" | "opportunity";
type Choice = { value: string; label: string };

const EMPTY_HOME: ExaSkillsHome = {
  summary: {},
  continue_learning: [],
  categories: [],
  featured_courses: [],
  challenges: [],
  opportunities: [],
  credentials: [],
  instructor_profile: null,
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function courseKey(course: Pick<ExaSkillsCourse, "slug" | "id">): string | number {
  return course.slug || course.id;
}

function formatMoney(value: unknown, asset = "USDT"): string {
  const numeric = numberValue(value);
  if (numeric <= 0) return "Free";
  return `${numeric.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${asset}`;
}

function courseProgress(item: Record<string, unknown>): number {
  return Math.min(100, Math.max(0, numberValue(item.progress_percentage)));
}

function quizChoices(question: ExaSkillsQuestion): Choice[] {
  if (Array.isArray(question.options)) {
    return question.options.map((option) => ({ value: String(option), label: String(option) }));
  }
  const options = record(question.options);
  return Object.entries(options).map(([key, label]) => ({ value: key, label: String(label) }));
}

function courseFromLearning(item: Record<string, unknown>): ExaSkillsCourse | null {
  const course = record(item.course);
  if (course.id === undefined || course.id === null) return null;
  return course as ExaSkillsCourse;
}

function Metric({ label, value }: { label: string; value: unknown }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{numberValue(value).toLocaleString()}</Text>
    </View>
  );
}

function CourseCard({
  course,
  busy,
  onEnroll,
  onView,
}: {
  course: ExaSkillsCourse;
  busy: boolean;
  onEnroll: () => void;
  onView: () => void;
}) {
  return (
    <View style={styles.courseCard}>
      <View style={styles.courseImage}>
        {course.thumbnail_url ? (
          <Image source={{ uri: course.thumbnail_url }} resizeMode="cover" style={styles.courseImageFill} />
        ) : (
          <Ionicons name="school-outline" size={35} color={colors.auric300} />
        )}
        <Text style={styles.difficultyBadge}>{course.difficulty || "All levels"}</Text>
      </View>
      <View style={styles.courseInfo}>
        <Text style={styles.courseTitle}>{course.title || "Untitled program"}</Text>
        <Text style={styles.courseDescription} numberOfLines={3}>{course.description || "No course description yet."}</Text>
        <View style={styles.courseMetaRow}>
          <Text style={styles.metaChip}>{course.category?.name || "General"}</Text>
          <Text style={styles.metaChip}>{numberValue(course.duration)} min</Text>
          <Text style={styles.metaChip}>{numberValue(course.enrollments_count)} learners</Text>
        </View>
        {course.instructor_name ? <Text style={styles.instructorName}>By {course.instructor_name}</Text> : null}
      </View>
      <View style={styles.courseFooter}>
        <View>
          <Text style={styles.tinyLabel}>Price</Text>
          <Text style={styles.price}>{formatMoney(course.price, course.settlement_asset || "USDT")}</Text>
        </View>
        <View style={styles.courseActions}>
          <Pressable onPress={onView} style={styles.cardSecondaryButton}>
            <Text style={styles.cardSecondaryText}>View</Text>
          </Pressable>
          <AnimatedPressable onPress={onEnroll} disabled={busy} style={[styles.cardPrimaryButton, busy && styles.disabledButton]}>
            {busy ? <ActivityIndicator size="small" color="#120f08" /> : (
              <Text style={styles.cardPrimaryText}>{numberValue(course.price) > 0 ? "Buy" : "Enroll"}</Text>
            )}
          </AnimatedPressable>
        </View>
      </View>
    </View>
  );
}

function ProgressCard({ item, onPress }: { item: Record<string, unknown>; onPress: () => void }) {
  const progress = courseProgress(item);
  const course = record(item.course);
  return (
    <Pressable onPress={onPress} style={styles.progressCard}>
      <View style={styles.progressHeader}>
        <Text style={styles.progressTitle} numberOfLines={2}>{text(course.title, "Course")}</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.auric300} />
      </View>
      <Text style={styles.meta}>Progress: {progress.toFixed(0)}%</Text>
      <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View>
    </Pressable>
  );
}

export default function ExaSkillsScreen({ fontsReady, onBack }: Props) {
  const { request } = useAuth();
  const [home, setHome] = useState<ExaSkillsHome>(EMPTY_HOME);
  const [screen, setScreen] = useState<Screen>("home");
  const [selectedCourse, setSelectedCourse] = useState<ExaSkillsCourse | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [selectedChallenge, setSelectedChallenge] = useState<Record<string, unknown> | null>(null);
  const [selectedOpportunity, setSelectedOpportunity] = useState<Record<string, unknown> | null>(null);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [assessmentResult, setAssessmentResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [courseLoading, setCourseLoading] = useState(false);
  const [enrollingId, setEnrollingId] = useState<string | number | null>(null);
  const [actionId, setActionId] = useState<string | number | null>(null);
  const [submittingAssessment, setSubmittingAssessment] = useState(false);
  const [lessonStarted, setLessonStarted] = useState(false);
  const [lessonElapsed, setLessonElapsed] = useState(0);
  const [challengeDescription, setChallengeDescription] = useState("");
  const [challengeRepository, setChallengeRepository] = useState("");
  const [challengeDemo, setChallengeDemo] = useState("");
  const [opportunityCoverNote, setOpportunityCoverNote] = useState("");
  const [opportunityPortfolio, setOpportunityPortfolio] = useState("");
  const [instructorDisplayName, setInstructorDisplayName] = useState("");
  const [instructorHeadline, setInstructorHeadline] = useState("");
  const [instructorBio, setInstructorBio] = useState("");
  const [instructorExpertise, setInstructorExpertise] = useState("");
  const [instructorPortfolio, setInstructorPortfolio] = useState("");
  const [instructorSubmitting, setInstructorSubmitting] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const courseSectionY = useRef(0);
  const opportunitySectionY = useRef(0);
  const detailRequestId = useRef(0);

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setHome(await fetchExaSkillsHome(request));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "ExaSkills is temporarily unavailable.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void loadHome(); }, [loadHome]);

  useEffect(() => {
    if (!lessonStarted) return undefined;
    const timer = setInterval(() => setLessonElapsed((elapsed) => elapsed + 1), 1000);
    return () => clearInterval(timer);
  }, [lessonStarted]);

  const summary = record(home.summary);
  const categories = home.categories || [];
  const courses = home.featured_courses || [];
  const challenges = home.challenges || [];
  const opportunities = home.opportunities || [];
  const continueLearning = home.continue_learning || [];
  const credentials = home.credentials || [];
  const instructorProfile = record(home.instructor_profile);

  const filteredCourses = useMemo(() => {
    const term = query.trim().toLowerCase();
    return courses.filter((course) => {
      const categoryMatches = selectedCategory === "all" ||
        course.category?.slug === selectedCategory ||
        course.category?.name === selectedCategory;
      const searchMatches = !term || [
        course.title,
        course.description,
        course.instructor_name,
        course.category?.name,
      ].some((value) => text(value).toLowerCase().includes(term));
      return categoryMatches && searchMatches;
    });
  }, [courses, query, selectedCategory]);

  const lessons = selectedCourse?.lessons || [];
  const currentLesson = lessons.find((lesson) => lesson.id === selectedLessonId) || lessons[0];
  const minimumWatchSeconds = numberValue(currentLesson?.minimum_watch_seconds);
  const canCompleteLesson = lessonStarted && lessonElapsed >= minimumWatchSeconds;
  const courseQuestions = selectedCourse?.quiz?.questions || [];

  const scrollTo = (y: number) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 10), animated: true });

  const openCourse = async (course: ExaSkillsCourse) => {
    const requestId = ++detailRequestId.current;
    const key = courseKey(course);
    setSelectedCourse(course);
    setSelectedLessonId(course.lessons?.[0]?.id ?? null);
    setAnswers({});
    setAssessmentResult(null);
    setLessonStarted(false);
    setLessonElapsed(0);
    setNotice("");
    setScreen("course");
    setCourseLoading(true);
    try {
      const details = await fetchExaSkillsCourse(request, key);
      if (requestId !== detailRequestId.current) return;
      setSelectedCourse(details);
      setSelectedLessonId(details.lessons?.[0]?.id ?? null);
    } catch (loadError) {
      if (requestId === detailRequestId.current) {
        setNotice(loadError instanceof Error ? loadError.message : "Course details are temporarily unavailable.");
      }
    } finally {
      if (requestId === detailRequestId.current) setCourseLoading(false);
    }
  };

  const confirmEnroll = (course: ExaSkillsCourse) => {
    const courseId = courseKey(course);
    const paid = numberValue(course.price) > 0;
    const execute = async () => {
      setEnrollingId(courseId);
      setNotice("");
      try {
        if (paid) await purchaseExaSkillsCourse(request, courseId);
        else await enrollExaSkillsCourse(request, courseId);
        await loadHome();
        setNotice(paid ? "Course purchase completed. Your learning dashboard has been updated." : "Enrollment confirmed. Your learning dashboard has been updated.");
      } catch (actionError) {
        setNotice(actionError instanceof Error ? actionError.message : "Course access could not be completed.");
      } finally {
        setEnrollingId(null);
      }
    };

    if (paid) {
      Alert.alert(
        "Confirm course purchase",
        `Buy ${course.title || "this course"} for ${formatMoney(course.price, course.settlement_asset || "USDT")}? The payment will use your ExaEarn funding balance.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Confirm purchase", onPress: () => void execute() },
        ],
      );
    } else {
      void execute();
    }
  };

  const markLessonComplete = async () => {
    if (!selectedCourse || !currentLesson) return;
    setActionId(currentLesson.id);
    setNotice("");
    try {
      await completeExaSkillsLesson(request, courseKey(selectedCourse), currentLesson.id, lessonElapsed);
      await loadHome();
      const refreshedCourse = await fetchExaSkillsCourse(request, courseKey(selectedCourse));
      setSelectedCourse(refreshedCourse);
      setNotice("Lesson completion saved to your ExaEarn learning progress.");
      setLessonStarted(false);
      setLessonElapsed(0);
    } catch (actionError) {
      setNotice(actionError instanceof Error ? actionError.message : "Lesson progress could not be saved.");
    } finally {
      setActionId(null);
    }
  };

  const submitAssessment = async () => {
    if (!selectedCourse || !courseQuestions.length) return;
    const missingAnswer = courseQuestions.some((question) => answers[String(question.id)] === undefined);
    if (missingAnswer) {
      setNotice("Answer each assessment question before submitting.");
      return;
    }
    setSubmittingAssessment(true);
    setNotice("");
    try {
      const payload = await submitExaSkillsAssessment(request, courseKey(selectedCourse), answers);
      setAssessmentResult(record(payload.data));
      await loadHome();
      setNotice("Assessment submitted. Review your result below.");
    } catch (actionError) {
      setNotice(actionError instanceof Error ? actionError.message : "The assessment could not be submitted.");
    } finally {
      setSubmittingAssessment(false);
    }
  };

  const submitChallenge = async () => {
    if (!selectedChallenge) return;
    const id = text(selectedChallenge.slug || selectedChallenge.id);
    if (!id || !challengeDescription.trim()) {
      setNotice("Describe your challenge submission before sending it.");
      return;
    }
    setActionId(id);
    setNotice("");
    try {
      await submitExaSkillsChallenge(request, id, {
        description: challengeDescription.trim(),
        ...(challengeRepository.trim() ? { repository_url: challengeRepository.trim() } : {}),
        ...(challengeDemo.trim() ? { demo_url: challengeDemo.trim() } : {}),
      });
      await loadHome();
      setNotice("Challenge submission saved. You can update it before the deadline.");
      setScreen("home");
    } catch (actionError) {
      setNotice(actionError instanceof Error ? actionError.message : "Challenge submission could not be saved.");
    } finally {
      setActionId(null);
    }
  };

  const applyOpportunity = async () => {
    if (!selectedOpportunity) return;
    const id = text(selectedOpportunity.slug || selectedOpportunity.id);
    if (!id || !opportunityCoverNote.trim()) {
      setNotice("Add a short cover note before applying.");
      return;
    }
    setActionId(id);
    setNotice("");
    try {
      await applyExaSkillsOpportunity(request, id, {
        cover_note: opportunityCoverNote.trim(),
        ...(opportunityPortfolio.trim() ? { portfolio_url: opportunityPortfolio.trim() } : {}),
      });
      await loadHome();
      setNotice("Opportunity application submitted.");
      setScreen("home");
    } catch (actionError) {
      setNotice(actionError instanceof Error ? actionError.message : "The opportunity application could not be submitted.");
    } finally {
      setActionId(null);
    }
  };

  const applyToTeach = async () => {
    if (!instructorDisplayName.trim()) {
      setNotice("Enter the name you want learners to see.");
      return;
    }
    setInstructorSubmitting(true);
    setNotice("");
    try {
      await submitExaSkillsInstructorApplication(request, {
        display_name: instructorDisplayName.trim(),
        ...(instructorHeadline.trim() ? { headline: instructorHeadline.trim() } : {}),
        ...(instructorBio.trim() ? { bio: instructorBio.trim() } : {}),
        expertise: instructorExpertise.split(",").map((item) => item.trim()).filter(Boolean),
        portfolio_links: instructorPortfolio.trim() ? [instructorPortfolio.trim()] : [],
      });
      await loadHome();
      setNotice("Instructor application submitted for review.");
      setScreen("home");
    } catch (actionError) {
      setNotice(actionError instanceof Error ? actionError.message : "Instructor application could not be submitted.");
    } finally {
      setInstructorSubmitting(false);
    }
  };

  const returnHome = () => {
    detailRequestId.current += 1;
    setLessonStarted(false);
    setScreen("home");
    setNotice("");
  };

  const renderHeader = (title: string, subtitle: string, onHeaderBack: () => void) => (
    <View style={styles.header}>
      <View style={styles.headerTop}>
        <View style={styles.brandIcon}><Ionicons name="school-outline" size={24} color={colors.auric300} /></View>
        <View style={styles.brandText}>
          <Text style={styles.brandEyebrow}>EXAEARN</Text>
          <Text style={styles.title}>{title}</Text>
        </View>
        <Pressable onPress={onHeaderBack} style={styles.backButton} accessibilityRole="button">
          <Ionicons name={title === "ExaSkills" ? "chevron-back" : "arrow-back"} size={17} color={colors.auric300} />
          <Text style={styles.backText}>{title === "ExaSkills" ? "Back" : "Back"}</Text>
        </Pressable>
      </View>
      <Text style={styles.subtitle}>{subtitle}</Text>
      {!fontsReady ? <Text style={styles.meta}>Loading brand fonts...</Text> : null}
    </View>
  );

  const renderHome = () => (
    <>
      {renderHeader("ExaSkills", "Learn. Build. Prove. Earn.", onBack)}
      <View style={styles.hero}>
        <View style={styles.heroTag}>
          <Ionicons name="sparkles-outline" size={14} color={colors.auric300} />
          <Text style={styles.heroTagText}>Learn · Build · Prove · Earn</Text>
        </View>
        <Text style={styles.heroTitle}>Learn skills. Prove what you can do. Get paid.</Text>
        <Text style={styles.heroDescription}>Develop real-world skills, build your portfolio, earn verified credentials and unlock paid opportunities inside ExaEarn.</Text>
        <View style={styles.heroActions}>
          <AnimatedPressable onPress={() => scrollTo(courseSectionY.current)} style={styles.heroPrimary}>
            <Text style={styles.heroPrimaryText}>Explore skills</Text>
            <Ionicons name="arrow-forward" size={16} color="#120f08" />
          </AnimatedPressable>
          <Pressable onPress={() => scrollTo(opportunitySectionY.current)} style={styles.heroSecondary}>
            <Text style={styles.heroSecondaryText}>Find opportunities</Text>
          </Pressable>
          <Pressable onPress={() => { setNotice(""); setScreen("instructor"); }} style={styles.heroSecondary}>
            <Text style={styles.heroSecondaryText}>Start teaching</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.summaryGrid}>
        <Metric label="Published programs" value={summary.published_courses} />
        <Metric label="Active learners" value={summary.active_learners} />
        <Metric label="Open challenges" value={summary.open_challenges} />
        <Metric label="Opportunities" value={summary.open_opportunities} />
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? (
        <View style={styles.errorCard}>
          <Text style={styles.sectionTitle}>ExaSkills could not load</Text>
          <Text style={styles.detailText}>{error}</Text>
          <Pressable onPress={() => void loadHome()} style={styles.errorRetry}><Text style={styles.cardSecondaryText}>Retry</Text></Pressable>
        </View>
      ) : null}
      {loading ? <ActivityIndicator color={colors.auric300} /> : null}

      <View
        style={styles.panel}
        onLayout={(event) => { courseSectionY.current = event.nativeEvent.layout.y; }}
      >
        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.eyebrow}>Marketplace</Text>
            <Text style={styles.sectionTitle}>Explore skills</Text>
          </View>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={16} color={colors.auric300} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search programs"
              placeholderTextColor="rgba(245,240,255,0.42)"
              style={styles.searchInput}
              returnKeyType="search"
            />
            {query ? <Pressable onPress={() => setQuery("")}><Ionicons name="close-circle" size={16} color={colors.muted} /></Pressable> : null}
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <Pressable onPress={() => setSelectedCategory("all")} style={[styles.categoryChip, selectedCategory === "all" && styles.categoryChipActive]}>
            <Text style={[styles.categoryChipText, selectedCategory === "all" && styles.categoryChipTextActive]}>All skills</Text>
          </Pressable>
          {categories.map((item) => {
            const key = item.slug || item.name || String(item.id);
            return (
              <Pressable key={String(item.id)} onPress={() => setSelectedCategory(key)} style={[styles.categoryChip, selectedCategory === key && styles.categoryChipActive]}>
                <Text style={[styles.categoryChipText, selectedCategory === key && styles.categoryChipTextActive]}>{item.name || "Category"}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {filteredCourses.length ? filteredCourses.map((course) => (
          <CourseCard
            key={String(courseKey(course))}
            course={course}
            busy={enrollingId === courseKey(course)}
            onEnroll={() => confirmEnroll(course)}
            onView={() => void openCourse(course)}
          />
        )) : (
          <View style={styles.emptyCard}>
            <Ionicons name="shield-checkmark-outline" size={28} color={colors.auric300} />
            <Text style={styles.cardTitle}>No programs available</Text>
            <Text style={styles.meta}>Published ExaSkills courses will appear here when administrators or approved instructors enable them.</Text>
          </View>
        )}
      </View>

      <View style={styles.twoColumn}>
        <View style={styles.panel}>
          <PanelHeading icon="trophy-outline" eyebrow="Build" title="Skill challenges" />
          {challenges.length ? challenges.map((challenge) => {
            const id = text(challenge.slug || challenge.id);
            return (
              <View key={id} style={styles.actionCard}>
                <View style={styles.actionCardHeading}>
                  <View style={styles.actionCardTitleWrap}>
                    <Text style={styles.cardTitle}>{text(challenge.title, "Skill challenge")}</Text>
                    <Text style={styles.meta}>{text(challenge.sponsor_name, "ExaSkills Sponsor")}</Text>
                  </View>
                  <Text style={styles.reward}>{formatMoney(challenge.reward_amount, text(challenge.reward_asset, "USDT"))}</Text>
                </View>
                <Text style={styles.cardDescription} numberOfLines={3}>{text(challenge.description, "Build and submit a project to this challenge.")}</Text>
                {challenge.deadline_at ? <Text style={styles.meta}>Deadline: {new Date(text(challenge.deadline_at)).toLocaleDateString()}</Text> : null}
                <AnimatedPressable
                  onPress={() => {
                    setSelectedChallenge(challenge);
                    setChallengeDescription("");
                    setChallengeRepository("");
                    setChallengeDemo("");
                    setNotice("");
                    setScreen("challenge");
                  }}
                  style={styles.outlineAction}
                >
                  <Text style={styles.outlineActionText}>Join / submit</Text>
                </AnimatedPressable>
              </View>
            );
          }) : <Text style={styles.emptyText}>No sponsored challenges are open right now.</Text>}
        </View>

        <View
          style={styles.panel}
          onLayout={(event) => { opportunitySectionY.current = event.nativeEvent.layout.y; }}
        >
          <PanelHeading icon="briefcase-outline" eyebrow="Earn" title="Paid opportunities" />
          {opportunities.length ? opportunities.map((opportunity) => {
            const id = text(opportunity.slug || opportunity.id);
            return (
              <View key={id} style={styles.actionCard}>
                <View style={styles.actionCardHeading}>
                  <View style={styles.actionCardTitleWrap}>
                    <Text style={styles.cardTitle}>{text(opportunity.title, "Opportunity")}</Text>
                    <Text style={styles.meta}>{text(opportunity.company_name, "ExaSkills employer")}</Text>
                  </View>
                  <Text style={styles.typeBadge}>{text(opportunity.type, "Opportunity")}</Text>
                </View>
                <Text style={styles.cardDescription} numberOfLines={3}>{text(opportunity.description)}</Text>
                <Text style={styles.reward}>{text(opportunity.compensation_label, "Compensation disclosed in opportunity")}</Text>
                {opportunity.deadline_at ? <Text style={styles.meta}>Deadline: {new Date(text(opportunity.deadline_at)).toLocaleDateString()}</Text> : null}
                <AnimatedPressable
                  onPress={() => {
                    setSelectedOpportunity(opportunity);
                    setOpportunityCoverNote("");
                    setOpportunityPortfolio("");
                    setNotice("");
                    setScreen("opportunity");
                  }}
                  style={styles.outlineAction}
                >
                  <Text style={styles.outlineActionText}>Apply</Text>
                </AnimatedPressable>
              </View>
            );
          }) : <Text style={styles.emptyText}>No paid opportunities are currently published.</Text>}
        </View>
      </View>

      <View style={styles.twoColumn}>
        <View style={styles.panel}>
          <PanelHeading icon="book-outline" eyebrow="My ExaSkills" title="Continue learning" />
          {continueLearning.length ? continueLearning.map((item, index) => {
            const course = courseFromLearning(item);
            if (!course) return null;
            return (
              <ProgressCard key={String(item.id || course.id || index)} item={item} onPress={() => void openCourse(course)} />
            );
          }) : <Text style={styles.emptyText}>Enroll in a program to start tracking progress.</Text>}
        </View>

        <View style={styles.panel}>
          <PanelHeading icon="ribbon-outline" eyebrow="Prove" title="Verified proof" />
          <ProofItem text="Credentials require completion evidence, assessments or project verification." />
          <ProofItem text="Public verification can be enabled without exposing private account data." />
          <ProofItem text="Portfolio and opportunity workflows are separated from wallet secrets." />
          {credentials.length ? (
            <View style={styles.credentials}>
              <Text style={styles.subsectionTitle}>Your credentials</Text>
              {credentials.map((credential, index) => (
                <View key={String(credential.id || index)} style={styles.credentialItem}>
                  <Ionicons name="checkmark-circle" size={17} color={colors.auric300} />
                  <View style={styles.credentialText}>
                    <Text style={styles.listTitle}>{text(record(credential.course).title || credential.title, "Verified credential")}</Text>
                    <Text style={styles.meta}>{text(credential.status, "Issued")}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.twoColumn}>
        <View style={styles.panel}>
          <PanelHeading icon="business-outline" eyebrow="Hire" title="For businesses" />
          <Text style={styles.detailText}>Sponsor practical challenges, post opportunities, and discover verified ExaSkills talent after business approval.</Text>
          <Pressable onPress={() => Alert.alert("Business Portal", "Business organization management is available through the ExaEarn web portal.")} style={styles.outlineAction}>
            <Text style={styles.outlineActionText}>Business portal</Text>
          </Pressable>
        </View>
        <View style={styles.panel}>
          <PanelHeading icon="school-outline" eyebrow="Teach" title="Instructor hub" />
          <Text style={styles.detailText}>Approved experts can publish paid programs, track students, and earn through the ExaSkills marketplace.</Text>
          <AnimatedPressable onPress={() => { setNotice(""); setScreen("instructor"); }} style={styles.goldAction}>
            <Text style={styles.goldActionText}>{instructorProfile.status ? "Update instructor application" : "Apply to teach"}</Text>
          </AnimatedPressable>
          <Pressable onPress={() => setScreen("instructorDashboard")} style={styles.outlineAction}>
            <Text style={styles.outlineActionText}>Instructor dashboard</Text>
          </Pressable>
          {instructorProfile.status ? <Text style={styles.meta}>Application status: {text(instructorProfile.status)}</Text> : null}
        </View>
      </View>
    </>
  );

  const renderCourse = () => {
    if (!selectedCourse) return null;
    const currentLessonMinimum = numberValue(currentLesson?.minimum_watch_seconds);
    const remaining = Math.max(0, currentLessonMinimum - lessonElapsed);
    const mediaAssets = currentLesson?.mediaAssets || currentLesson?.media_assets || [];
    return (
      <>
        {renderHeader("Course details", selectedCourse.title || "ExaSkills program", returnHome)}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {courseLoading ? <ActivityIndicator color={colors.auric300} /> : null}
        <View style={styles.panel}>
          <Text style={styles.eyebrow}>{selectedCourse.category?.name || "ExaSkills program"}</Text>
          <Text style={styles.courseDetailTitle}>{selectedCourse.title || "Untitled program"}</Text>
          <Text style={styles.detailText}>{selectedCourse.description || "No course description yet."}</Text>
          <View style={styles.courseMetaRow}>
            <Text style={styles.metaChip}>{selectedCourse.difficulty || "All levels"}</Text>
            <Text style={styles.metaChip}>{numberValue(selectedCourse.duration)} min</Text>
            <Text style={styles.metaChip}>{numberValue(selectedCourse.enrollments_count)} learners</Text>
          </View>
          {selectedCourse.instructor_name ? <Text style={styles.meta}>Instructor: {selectedCourse.instructor_name}</Text> : null}
          {selectedCourse.credential_available ? <Text style={styles.credentialAvailable}>Verified credential available on completion</Text> : null}
          <View style={styles.coursePriceRow}>
            <View>
              <Text style={styles.tinyLabel}>Course price</Text>
              <Text style={styles.price}>{formatMoney(selectedCourse.price, selectedCourse.settlement_asset || "USDT")}</Text>
            </View>
            <AnimatedPressable
              onPress={() => confirmEnroll(selectedCourse)}
              disabled={enrollingId === courseKey(selectedCourse)}
              style={[styles.goldAction, styles.buyButton, enrollingId === courseKey(selectedCourse) && styles.disabledButton]}
            >
              <Text style={styles.goldActionText}>{numberValue(selectedCourse.price) > 0 ? "Buy course" : "Enroll free"}</Text>
            </AnimatedPressable>
          </View>
        </View>

        <View style={styles.panel}>
          <PanelHeading icon="play-circle-outline" eyebrow="Learn" title="Course player" />
          {lessons.length ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {lessons.map((lesson, index) => (
                  <Pressable
                    key={lesson.id}
                    onPress={() => {
                      setSelectedLessonId(lesson.id);
                      setLessonStarted(false);
                      setLessonElapsed(0);
                    }}
                    style={[styles.lessonPill, currentLesson?.id === lesson.id && styles.lessonPillActive]}
                  >
                    <Text style={[styles.lessonPillText, currentLesson?.id === lesson.id && styles.lessonPillTextActive]}>
                      {lesson.order_index || index + 1}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              {currentLesson ? (
                <View style={styles.lessonPanel}>
                  <Text style={styles.cardTitle}>{currentLesson.title || "Lesson"}</Text>
                  {currentLesson.content ? <Text style={styles.detailText}>{currentLesson.content}</Text> : <Text style={styles.meta}>This lesson uses attached media or resources.</Text>}
                  {mediaAssets.length ? <Text style={styles.meta}>{mediaAssets.length} learning resource{mediaAssets.length === 1 ? "" : "s"} attached.</Text> : null}
                  {currentLessonMinimum > 0 ? (
                    <Text style={styles.meta}>
                      {lessonStarted ? `Study timer: ${lessonElapsed}s / ${currentLessonMinimum}s` : `Minimum study time: ${currentLessonMinimum}s`}
                    </Text>
                  ) : null}
                  {!lessonStarted ? (
                    <AnimatedPressable onPress={() => { setLessonElapsed(0); setLessonStarted(true); }} style={styles.outlineAction}>
                      <Text style={styles.outlineActionText}>Start lesson</Text>
                    </AnimatedPressable>
                  ) : (
                    <AnimatedPressable
                      onPress={() => void markLessonComplete()}
                      disabled={!canCompleteLesson || actionId === currentLesson.id}
                      style={[styles.goldAction, (!canCompleteLesson || actionId === currentLesson.id) && styles.disabledButton]}
                    >
                      {actionId === currentLesson.id ? <ActivityIndicator color="#120f08" /> : (
                        <Text style={[styles.goldActionText, !canCompleteLesson && styles.disabledText]}>
                          {canCompleteLesson ? "Mark lesson complete" : `Continue for ${remaining}s`}
                        </Text>
                      )}
                    </AnimatedPressable>
                  )}
                </View>
              ) : null}
            </>
          ) : <Text style={styles.emptyText}>No lessons are available yet.</Text>}
        </View>

        <View style={styles.panel}>
          <PanelHeading icon="help-circle-outline" eyebrow="Prove" title="Course assessment" />
          {courseQuestions.length ? (
            <>
              {courseQuestions.map((question, index) => (
                <View key={question.id} style={styles.questionCard}>
                  <Text style={styles.questionText}>{index + 1}. {question.question || "Assessment question"}</Text>
                  {quizChoices(question).map((choice) => {
                    const checked = answers[String(question.id)] === choice.value;
                    return (
                      <Pressable
                        key={`${question.id}-${choice.value}`}
                        onPress={() => {
                          setAnswers((current) => ({ ...current, [String(question.id)]: choice.value }));
                          setAssessmentResult(null);
                        }}
                        style={styles.answerRow}
                      >
                        <Ionicons name={checked ? "radio-button-on" : "radio-button-off"} size={18} color={colors.auric300} />
                        <Text style={styles.answerText}>{choice.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              <AnimatedPressable onPress={() => void submitAssessment()} disabled={submittingAssessment} style={[styles.goldAction, submittingAssessment && styles.disabledButton]}>
                {submittingAssessment ? <ActivityIndicator color="#120f08" /> : <Text style={styles.goldActionText}>Submit assessment</Text>}
              </AnimatedPressable>
              {assessmentResult ? (
                <View style={styles.assessmentResult}>
                  <Text style={styles.cardTitle}>{assessmentResult.passed ? "Assessment passed" : "Assessment submitted"}</Text>
                  <Text style={styles.meta}>Score: {text(assessmentResult.score, "Pending")}{assessmentResult.passed ? "" : " · Review the course material and try again if attempts remain."}</Text>
                </View>
              ) : null}
            </>
          ) : <Text style={styles.emptyText}>There is no assessment for this program.</Text>}
          {selectedCourse.quiz?.max_attempts ? <Text style={styles.meta}>Maximum attempts: {selectedCourse.quiz.max_attempts}</Text> : null}
        </View>
      </>
    );
  };

  const renderInstructorForm = () => (
    <>
      {renderHeader("Apply to teach", "Share your expertise and submit your instructor profile for review.", returnHome)}
      <View style={styles.panel}>
        <FormField label="Display name" value={instructorDisplayName} onChangeText={setInstructorDisplayName} placeholder="Name learners will see" />
        <FormField label="Professional headline" value={instructorHeadline} onChangeText={setInstructorHeadline} placeholder="e.g. Product designer and mentor" />
        <FormField label="Biography" value={instructorBio} onChangeText={setInstructorBio} placeholder="Describe your experience and what you teach" multiline />
        <FormField label="Areas of expertise" value={instructorExpertise} onChangeText={setInstructorExpertise} placeholder="Separate skills with commas" />
        <FormField label="Portfolio link (optional)" value={instructorPortfolio} onChangeText={setInstructorPortfolio} placeholder="https://..." autoCapitalize="none" keyboardType="url" />
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <Text style={styles.meta}>Applications are reviewed before instructor publishing access is enabled.</Text>
        <AnimatedPressable onPress={() => void applyToTeach()} disabled={instructorSubmitting} style={[styles.goldAction, instructorSubmitting && styles.disabledButton]}>
          {instructorSubmitting ? <ActivityIndicator color="#120f08" /> : <Text style={styles.goldActionText}>Submit instructor application</Text>}
        </AnimatedPressable>
      </View>
    </>
  );

  const renderInstructorDashboard = () => (
    <>
      {renderHeader("Instructor dashboard", "Instructor profile and application status.", returnHome)}
      <View style={styles.panel}>
        <PanelHeading icon="school-outline" eyebrow="Teach" title="Your instructor profile" />
        {instructorProfile.status ? (
          <>
            <Text style={styles.cardTitle}>{text(instructorProfile.display_name, "Instructor profile")}</Text>
            <Text style={styles.detailText}>{text(instructorProfile.headline, "Instructor profile is on file.")}</Text>
            <Text style={styles.statusBadge}>Status: {text(instructorProfile.status)}</Text>
            {instructorProfile.bio ? <Text style={styles.detailText}>{text(instructorProfile.bio)}</Text> : null}
          </>
        ) : (
          <>
            <Text style={styles.detailText}>You have not submitted an instructor application yet. Approved instructors can publish programs and manage learners.</Text>
            <AnimatedPressable onPress={() => setScreen("instructor")} style={styles.goldAction}>
              <Text style={styles.goldActionText}>Apply to teach</Text>
            </AnimatedPressable>
          </>
        )}
        <Text style={styles.meta}>Instructor course management tools are available after approval.</Text>
      </View>
    </>
  );

  const renderChallengeForm = () => (
    <>
      {renderHeader("Join challenge", text(selectedChallenge?.title, "Submit your work"), returnHome)}
      <View style={styles.panel}>
        <Text style={styles.cardTitle}>{text(selectedChallenge?.title, "Skill challenge")}</Text>
        <Text style={styles.detailText}>{text(selectedChallenge?.description)}</Text>
        <FormField label="Your submission" value={challengeDescription} onChangeText={setChallengeDescription} placeholder="Describe your solution or project" multiline />
        <FormField label="Repository URL (optional)" value={challengeRepository} onChangeText={setChallengeRepository} placeholder="https://..." autoCapitalize="none" keyboardType="url" />
        <FormField label="Demo URL (optional)" value={challengeDemo} onChangeText={setChallengeDemo} placeholder="https://..." autoCapitalize="none" keyboardType="url" />
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <AnimatedPressable onPress={() => void submitChallenge()} disabled={actionId !== null} style={[styles.goldAction, actionId !== null && styles.disabledButton]}>
          {actionId !== null ? <ActivityIndicator color="#120f08" /> : <Text style={styles.goldActionText}>Submit challenge</Text>}
        </AnimatedPressable>
      </View>
    </>
  );

  const renderOpportunityForm = () => (
    <>
      {renderHeader("Apply for opportunity", text(selectedOpportunity?.title, "Opportunity application"), returnHome)}
      <View style={styles.panel}>
        <Text style={styles.cardTitle}>{text(selectedOpportunity?.title, "Paid opportunity")}</Text>
        <Text style={styles.meta}>{text(selectedOpportunity?.company_name, "ExaSkills employer")} · {text(selectedOpportunity?.type, "Opportunity")}</Text>
        <Text style={styles.detailText}>{text(selectedOpportunity?.description)}</Text>
        <FormField label="Cover note" value={opportunityCoverNote} onChangeText={setOpportunityCoverNote} placeholder="Tell the employer why you are a good fit" multiline />
        <FormField label="Portfolio URL (optional)" value={opportunityPortfolio} onChangeText={setOpportunityPortfolio} placeholder="https://..." autoCapitalize="none" keyboardType="url" />
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <AnimatedPressable onPress={() => void applyOpportunity()} disabled={actionId !== null} style={[styles.goldAction, actionId !== null && styles.disabledButton]}>
          {actionId !== null ? <ActivityIndicator color="#120f08" /> : <Text style={styles.goldActionText}>Submit application</Text>}
        </AnimatedPressable>
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadHome()} tintColor={colors.auric300} />}
        keyboardShouldPersistTaps="handled"
      >
        {screen === "home" ? renderHome() : null}
        {screen === "course" ? renderCourse() : null}
        {screen === "instructor" ? renderInstructorForm() : null}
        {screen === "instructorDashboard" ? renderInstructorDashboard() : null}
        {screen === "challenge" ? renderChallengeForm() : null}
        {screen === "opportunity" ? renderOpportunityForm() : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function PanelHeading({ icon, eyebrow, title }: { icon: keyof typeof Ionicons.glyphMap; eyebrow: string; title: string }) {
  return (
    <View style={styles.panelHeading}>
      <View style={styles.panelIcon}><Ionicons name={icon} size={17} color={colors.auric300} /></View>
      <View>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
    </View>
  );
}

function ProofItem({ text: label }: { text: string }) {
  return (
    <View style={styles.proofItem}>
      <Ionicons name="checkmark-circle-outline" size={17} color={colors.auric300} />
      <Text style={styles.detailText}>{label}</Text>
    </View>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  autoCapitalize,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  keyboardType?: "default" | "url";
}) {
  return (
    <View style={styles.formField}>
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="rgba(245,240,255,0.42)"
        style={[styles.formInput, multiline && styles.formTextarea]}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { padding: 16, gap: 14, paddingBottom: 38 },
  header: { borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: colors.cosmic900, borderRadius: 20, padding: 14, gap: 8 },
  headerTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, backgroundColor: "rgba(244,197,94,0.1)", borderRadius: 13 },
  brandText: { flex: 1 },
  brandEyebrow: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9, letterSpacing: 2 },
  title: { color: colors.violetText, fontFamily: fonts.display, fontSize: 23 },
  backButton: { flexDirection: "row", alignItems: "center", gap: 3, paddingVertical: 8, paddingLeft: 5 },
  backText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 11 },
  subtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  meta: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  hero: { borderWidth: 1, borderColor: "rgba(249,226,173,0.28)", backgroundColor: colors.cosmic900, borderRadius: 21, padding: 16, gap: 11 },
  heroTag: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, borderWidth: 1, borderColor: "rgba(249,226,173,0.3)", backgroundColor: "rgba(244,197,94,0.08)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  heroTagText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 10, letterSpacing: 0.6 },
  heroTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 27, lineHeight: 34 },
  heroDescription: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 20 },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  heroPrimary: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: colors.auric300, borderRadius: 12, paddingHorizontal: 12 },
  heroPrimaryText: { color: "#120f08", fontFamily: fonts.semibold, fontSize: 11 },
  heroSecondary: { minHeight: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 12, paddingHorizontal: 10 },
  heroSecondaryText: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 10 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metric: { width: "48%", flexGrow: 1, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 15, padding: 11 },
  metricLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 9, textTransform: "uppercase", letterSpacing: 0.7 },
  metricValue: { color: colors.auric300, fontFamily: fonts.display, fontSize: 21, marginTop: 5 },
  notice: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 12, lineHeight: 18, borderWidth: 1, borderColor: "rgba(249,226,173,0.22)", backgroundColor: "rgba(244,197,94,0.07)", borderRadius: 12, padding: 10 },
  errorCard: { borderWidth: 1, borderColor: "rgba(255,100,100,0.3)", backgroundColor: "rgba(120,25,25,0.16)", borderRadius: 15, padding: 13, gap: 8 },
  errorRetry: { alignSelf: "flex-start", borderWidth: 1, borderColor: "rgba(249,226,173,0.3)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  panel: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 19, padding: 13, gap: 12 },
  sectionHeading: { gap: 10 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase" },
  sectionTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 18 },
  searchBox: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 12, paddingHorizontal: 10 },
  searchInput: { flex: 1, color: colors.violetText, fontFamily: fonts.body, fontSize: 12, paddingVertical: 8 },
  chipRow: { gap: 7, paddingRight: 8 },
  categoryChip: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7 },
  categoryChipActive: { borderColor: colors.auric300, backgroundColor: "rgba(244,197,94,0.12)" },
  categoryChipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 10 },
  categoryChipTextActive: { color: colors.auric300 },
  courseCard: { overflow: "hidden", borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 15 },
  courseImage: { height: 135, alignItems: "center", justifyContent: "center", backgroundColor: "#151a2d" },
  courseImageFill: { width: "100%", height: "100%" },
  difficultyBadge: { position: "absolute", top: 8, right: 8, overflow: "hidden", borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: "rgba(6,9,20,0.85)", borderRadius: 999, color: colors.violetText, fontFamily: fonts.medium, fontSize: 9, paddingHorizontal: 8, paddingVertical: 5 },
  courseInfo: { padding: 11, gap: 7 },
  courseTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 14 },
  courseDescription: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  courseMetaRow: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  metaChip: { overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.06)", color: colors.muted, fontFamily: fonts.body, fontSize: 9, paddingHorizontal: 8, paddingVertical: 5 },
  instructorName: { color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  courseFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderTopWidth: 1, borderTopColor: colors.cosmic700, padding: 10 },
  tinyLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 9 },
  price: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12, marginTop: 3 },
  courseActions: { flexDirection: "row", gap: 6 },
  cardSecondaryButton: { minWidth: 53, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 8 },
  cardSecondaryText: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 10 },
  cardPrimaryButton: { minWidth: 61, alignItems: "center", justifyContent: "center", backgroundColor: colors.auric300, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  cardPrimaryText: { color: "#120f08", fontFamily: fonts.semibold, fontSize: 10 },
  disabledButton: { opacity: 0.5 },
  twoColumn: { gap: 12 },
  panelHeading: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 2 },
  panelIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: "rgba(244,197,94,0.08)", borderRadius: 11 },
  actionCard: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 13, padding: 11, gap: 8 },
  actionCardHeading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  actionCardTitleWrap: { flex: 1, gap: 4 },
  cardTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 13 },
  cardDescription: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  reward: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11 },
  typeBadge: { color: colors.muted, fontFamily: fonts.medium, fontSize: 9, borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 4 },
  outlineAction: { minHeight: 39, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, borderRadius: 11, paddingHorizontal: 12 },
  outlineActionText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11, textAlign: "center" },
  emptyText: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  emptyCard: { alignItems: "flex-start", gap: 8, borderWidth: 1, borderStyle: "dashed", borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 14, padding: 15 },
  progressCard: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 13, padding: 11, gap: 7 },
  progressHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  progressTitle: { flex: 1, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  progressTrack: { height: 6, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 999 },
  progressFill: { height: "100%", backgroundColor: colors.auric300, borderRadius: 999 },
  proofItem: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  credentials: { borderTopWidth: 1, borderTopColor: colors.cosmic700, paddingTop: 10, gap: 8 },
  subsectionTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  credentialItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  credentialText: { flex: 1, gap: 2 },
  listTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  detailText: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 19 },
  courseDetailTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 23, lineHeight: 30 },
  coursePriceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderTopWidth: 1, borderTopColor: colors.cosmic700, paddingTop: 10 },
  goldAction: { minHeight: 43, flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: colors.auric300, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 },
  goldActionText: { color: "#120f08", fontFamily: fonts.semibold, fontSize: 11, textAlign: "center" },
  disabledText: { color: "rgba(18,15,8,0.6)" },
  buyButton: { minWidth: 120 },
  credentialAvailable: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 11 },
  lessonPill: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 17 },
  lessonPillActive: { borderColor: colors.auric300, backgroundColor: "rgba(244,197,94,0.14)" },
  lessonPillText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11 },
  lessonPillTextActive: { color: colors.auric300 },
  lessonPanel: { gap: 10, borderTopWidth: 1, borderTopColor: colors.cosmic700, paddingTop: 12 },
  questionCard: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 13, padding: 11, gap: 8 },
  questionText: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 18 },
  answerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  answerText: { flex: 1, color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  assessmentResult: { borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: "rgba(244,197,94,0.07)", borderRadius: 12, padding: 10, gap: 5 },
  statusBadge: { alignSelf: "flex-start", color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11, borderWidth: 1, borderColor: colors.auric300, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  formField: { gap: 6 },
  formLabel: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  formInput: { minHeight: 44, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 11, color: colors.violetText, fontFamily: fonts.body, fontSize: 12, paddingHorizontal: 11 },
  formTextarea: { minHeight: 100, paddingTop: 10 },
});
