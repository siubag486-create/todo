"use client";

import * as React from "react";
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Circle,
  GripVertical,
  Pencil,
  Plus,
  Trash2
} from "lucide-react";
import { format } from "date-fns";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

type Priority = "high" | "medium" | "low";
type Filter = "all" | "active" | "completed" | "today";
type Locale = "ko" | "en";
type FortuneGender = "female" | "male" | "other";

type Task = {
  id: string;
  title: string;
  priority: Priority;
  dueDate: string | null;
  completed: boolean;
  order: number;
  createdAt: number;
};

const STORAGE_KEY = "flowtodo.tasks.v1";
const MEMO_STORAGE_KEY = "flowtodo.daily-memos.v1";
const FORTUNE_STORAGE_KEY = "flowtodo.daily-fortunes.v1";
const FORTUNE_PROFILE_STORAGE_KEY = "flowtodo.fortune-profile.v1";
const LOCALE_STORAGE_KEY = "flowtodo.locale.v1";

const FORTUNE_DRAW_STORAGE_KEY = "flowtodo.fortune-draw-counts.v1";

const FORTUNE_PARTS: Record<Locale, { open: string[]; flow: string[]; action: string[]; close: string[] }> = {
  en: {
    open: [
      "Your timing is stronger than it feels today.",
      "A focused day is available if you choose it early.",
      "Today rewards decisive starts over perfect plans.",
      "Your luck rises when you commit to one clear priority.",
      "This is a good day to reduce noise and increase direction."
    ],
    flow: [
      "The first hour sets the tone, so protect it from small distractions.",
      "Short focus cycles will outperform long uncertain sessions.",
      "You will gain momentum after the first completed task.",
      "A calm pace will beat a rushed schedule today.",
      "Clarity appears as soon as you move one item to done."
    ],
    action: [
      "Pick the hardest task and give it 25 uninterrupted minutes.",
      "Write the next three steps before touching messages or feeds.",
      "Close one open loop before starting anything new.",
      "Trim one non-essential task and reinvest that time in priority work.",
      "Capture one useful idea immediately and turn it into an action."
    ],
    close: [
      "By tonight, small consistent execution will look like real progress.",
      "Your best result today comes from completion, not complexity.",
      "Finish one meaningful thing and the rest of the day will align.",
      "Simple decisions made early will pay off later this evening.",
      "Treat momentum as your advantage and keep it moving."
    ]
  },
  ko: {
    open: [
      "오늘은 생각보다 타이밍이 좋은 날입니다.",
      "초반 선택만 잘하면 집중 흐름을 만들 수 있습니다.",
      "완벽한 계획보다 빠른 시작이 유리한 날입니다.",
      "우선순위를 분명히 하면 운이 따라옵니다.",
      "잡음을 줄일수록 방향이 선명해지는 하루입니다."
    ],
    flow: [
      "첫 1시간의 리듬이 오늘 전체 성과를 좌우합니다.",
      "긴 몰입 한 번보다 짧은 집중 반복이 더 효과적입니다.",
      "첫 완료 하나가 만들어내는 가속이 큽니다.",
      "급한 속도보다 안정된 페이스가 더 멀리 갑니다.",
      "한 가지를 끝내는 순간 다음 판단이 쉬워집니다."
    ],
    action: [
      "가장 어려운 작업에 25분만 먼저 투자해 보세요.",
      "메시지 확인 전에 다음 3단계를 먼저 적어보세요.",
      "새로운 일 시작 전에 열린 작업 하나를 닫아보세요.",
      "덜 중요한 일 하나를 과감히 덜어내세요.",
      "떠오른 아이디어 하나를 바로 실행 가능한 할 일로 바꾸세요."
    ],
    close: [
      "오늘 밤에는 작은 실행의 누적이 큰 진전으로 보일 것입니다.",
      "복잡함보다 완료가 오늘의 성과를 만듭니다.",
      "의미 있는 한 가지를 끝내면 하루 전체가 정리됩니다.",
      "초반의 단순한 결정이 저녁에 여유를 만듭니다.",
      "흐름이 붙는 순간을 놓치지 말고 끝까지 이어가세요."
    ]
  }
};

function hashString(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed: number) {
  let t = seed + 0x6d2b79f5;
  return () => {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWithSeed(values: string[], seed: number) {
  const random = createSeededRandom(seed);
  return values[Math.floor(random() * values.length)];
}

function generateFortune(locale: Locale, dateKey: string, drawIndex: number) {
  const seedBase = hashString(`${locale}:${dateKey}:${drawIndex}`);
  const parts = FORTUNE_PARTS[locale];
  const open = pickWithSeed(parts.open, seedBase + 11);
  const flow = pickWithSeed(parts.flow, seedBase + 23);
  const action = pickWithSeed(parts.action, seedBase + 37);
  const close = pickWithSeed(parts.close, seedBase + 53);
  return `${open} ${flow} ${action} ${close}`;
}

function getBirthNumber(birthDate: string) {
  const digits = birthDate.replaceAll("-", "");
  const total = digits.split("").reduce((sum, digit) => sum + Number(digit), 0);
  return total % 9 || 9;
}

function generatePersonalFortune(
  locale: Locale,
  dateKey: string,
  birthDate: string,
  gender: FortuneGender,
  drawIndex: number
) {
  const birthNumber = getBirthNumber(birthDate);
  const personalizedSeed = hashString(`${locale}:${dateKey}:${birthDate}:${gender}:${drawIndex}`);
  const parts = FORTUNE_PARTS[locale];
  const open = pickWithSeed(parts.open, personalizedSeed + 11);
  const action = pickWithSeed(parts.action, personalizedSeed + 23);
  const close = pickWithSeed(parts.close, personalizedSeed + 37);

  if (locale === "ko") {
    const genderTone =
      gender === "male"
        ? "오늘은 추진력을 앞세우되, 마무리에서 디테일을 챙기는 것이 유리합니다."
        : gender === "female"
          ? "오늘은 섬세한 판단이 큰 차이를 만들고, 관계 속 기회가 성과로 이어질 수 있습니다."
          : "오늘은 균형감 있는 시선이 강점이 되어, 선택의 정확도를 높여줍니다.";
    return `${open} 생년월일 수(${birthNumber}) 기준으로 오늘은 ${birthNumber <= 3 ? "시작" : birthNumber <= 6 ? "정리" : "확장"} 흐름이 강하고, ${genderTone} ${action} ${close}`;
  }

  const genderTone =
    gender === "male"
      ? "Lead with momentum, but make your final pass detail-accurate."
      : gender === "female"
        ? "Your precision in decisions can create a strong practical advantage today."
        : "Your balanced perspective increases decision quality across the day.";
  return `${open} Based on your birth number (${birthNumber}), today emphasizes ${birthNumber <= 3 ? "starting" : birthNumber <= 6 ? "organizing" : "expanding"} energy, and ${genderTone} ${action} ${close}`;
}

const I18N: Record<
  Locale,
  {
    labelEn: string;
    labelKo: string;
    capture: string;
    quickAdd: string;
    quickAddDesc: string;
    add: string;
    priority: string;
    dueDate: string;
    todayProgress: string;
    todayProgressDesc: string;
    active: string;
    completed: string;
    tasksCompletedSuffix: string;
    all: string;
    filterActive: string;
    filterCompleted: string;
    today: string;
    activeTasks: string;
    completedTasks: string;
    noActive: string;
    noCompleted: string;
    dueToday: string;
    overdue: string;
    markActive: string;
    markComplete: string;
    editTask: string;
    deleteTask: string;
    dragTask: string;
    todayFortune: string;
    fortuneDescPrefix: string;
    drawFortune: string;
    fortuneDefault: string;
    memoArchive: string;
    memoArchiveDesc: string;
    memoDate: string;
    goToday: string;
    editing: string;
    memoPlaceholder: string;
    notSavedYet: string;
    saveMemo: string;
    savedDates: string;
    noSavedMemos: string;
  }
> = {
  en: {
    labelEn: "EN",
    labelKo: "KO",
    capture: "Capture tasks instantly, prioritize clearly, and track today with smooth interactions.",
    quickAdd: "Quick Add",
    quickAddDesc: "Press Enter to add, Escape to cancel, and double-click to edit inline.",
    add: "Add",
    priority: "Priority",
    dueDate: "Due Date",
    todayProgress: "Today Progress",
    todayProgressDesc: "Completion rate and count for tasks due today",
    active: "Active",
    completed: "Completed",
    tasksCompletedSuffix: "tasks completed",
    all: "All",
    filterActive: "Active",
    filterCompleted: "Completed",
    today: "Today",
    activeTasks: "Active Tasks",
    completedTasks: "Completed Tasks",
    noActive: "No active tasks match this filter.",
    noCompleted: "No completed tasks yet.",
    dueToday: "Due today",
    overdue: "Overdue",
    markActive: "Mark active",
    markComplete: "Mark complete",
    editTask: "Edit task",
    deleteTask: "Delete task",
    dragTask: "Drag task",
    todayFortune: "Today Fortune",
    fortuneDescPrefix: "Random guidance for",
    drawFortune: "Draw Fortune",
    fortuneDefault: "Press Draw Fortune to reveal today's fortune.",
    memoArchive: "Daily Memo Archive",
    memoArchiveDesc: "Save and browse memos by date",
    memoDate: "Memo Date",
    goToday: "Go Today",
    editing: "Editing",
    memoPlaceholder: "Write a memo for the selected date...",
    notSavedYet: "Not saved yet",
    saveMemo: "Save Memo",
    savedDates: "Saved Dates",
    noSavedMemos: "No saved memos yet."
  },
  ko: {
    labelEn: "영어",
    labelKo: "한국어",
    capture: "할 일을 빠르게 기록하고 우선순위를 정리하며 오늘의 진행을 부드럽게 관리하세요.",
    quickAdd: "빠른 추가",
    quickAddDesc: "Enter로 추가, Escape로 취소, 더블클릭으로 인라인 수정.",
    add: "추가",
    priority: "우선순위",
    dueDate: "마감일",
    todayProgress: "오늘 진행률",
    todayProgressDesc: "오늘 마감인 작업의 완료율과 개수",
    active: "진행중",
    completed: "완료",
    tasksCompletedSuffix: "개 완료",
    all: "전체",
    filterActive: "진행중",
    filterCompleted: "완료",
    today: "오늘",
    activeTasks: "진행중 작업",
    completedTasks: "완료된 작업",
    noActive: "이 필터에 맞는 진행중 작업이 없습니다.",
    noCompleted: "완료된 작업이 없습니다.",
    dueToday: "오늘 마감",
    overdue: "기한 지남",
    markActive: "진행중으로 변경",
    markComplete: "완료로 변경",
    editTask: "작업 수정",
    deleteTask: "작업 삭제",
    dragTask: "작업 순서 이동",
    todayFortune: "오늘의 운세",
    fortuneDescPrefix: "랜덤 가이드",
    drawFortune: "운세 뽑기",
    fortuneDefault: "운세 뽑기를 눌러 오늘의 운세를 확인하세요.",
    memoArchive: "데일리 메모 아카이브",
    memoArchiveDesc: "날짜별 메모 저장 및 조회",
    memoDate: "메모 날짜",
    goToday: "오늘로 이동",
    editing: "편집중",
    memoPlaceholder: "선택한 날짜의 메모를 입력하세요...",
    notSavedYet: "아직 저장되지 않음",
    saveMemo: "메모 저장",
    savedDates: "저장된 날짜",
    noSavedMemos: "저장된 메모가 없습니다."
  }
};

const priorityRank: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2
};

const priorityClass: Record<Priority, string> = {
  high: "bg-red-500",
  medium: "bg-amber-400",
  low: "bg-zinc-500"
};

function sortByPriorityAndOrder(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const p = priorityRank[a.priority] - priorityRank[b.priority];
    if (p !== 0) return p;
    return a.order - b.order;
  });
}

function isDueToday(task: Task) {
  if (!task.dueDate) return false;
  return task.dueDate === format(new Date(), "yyyy-MM-dd");
}

function isOverdue(task: Task) {
  if (!task.dueDate || task.completed) return false;
  return task.dueDate < format(new Date(), "yyyy-MM-dd");
}

function matchesFilter(task: Task, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "active") return !task.completed;
  if (filter === "completed") return task.completed;
  return isDueToday(task);
}

function openNativeDatePicker(input: HTMLInputElement) {
  const pickerInput = input as HTMLInputElement & { showPicker?: () => void };
  pickerInput.showPicker?.();
}

type SortableTaskItemProps = {
  labels: {
    markActive: string;
    markComplete: string;
    dueToday: string;
    overdue: string;
    editTask: string;
    deleteTask: string;
    dragTask: string;
    priority: Record<Priority, string>;
  };
  task: Task;
  isEditing: boolean;
  editValue: string;
  onEditValue: (value: string) => void;
  onEditStart: () => void;
  onEditCancel: () => void;
  onEditSave: () => void;
  onToggleComplete: () => void;
  onDelete: () => void;
  onPriorityChange: (priority: Priority) => void;
  onDueDateChange: (value: string) => void;
  draggable: boolean;
};

function SortableTaskItem({
  labels,
  task,
  isEditing,
  editValue,
  onEditValue,
  onEditStart,
  onEditCancel,
  onEditSave,
  onToggleComplete,
  onDelete,
  onPriorityChange,
  onDueDateChange,
  draggable
}: SortableTaskItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !draggable
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition
  };

  return (
    <motion.li
      ref={setNodeRef}
      style={style}
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className={cn(
        "group rounded-lg border border-white/15 bg-zinc-950/60 p-3 backdrop-blur-sm",
        task.completed && "opacity-60",
        isDragging && "ring-2 ring-white/30"
      )}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onToggleComplete}
          className="mt-1 text-zinc-200 transition hover:text-white"
          aria-label={task.completed ? labels.markActive : labels.markComplete}
        >
          {task.completed ? <Check size={18} /> : <Circle size={18} />}
        </button>
        <div className="flex-1 space-y-2">
          {isEditing ? (
            <Input
              value={editValue}
              onChange={(event) => onEditValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onEditSave();
                if (event.key === "Escape") onEditCancel();
              }}
              autoFocus
              className="h-9 border-white/20 bg-black/40"
            />
          ) : (
            <p
              onDoubleClick={onEditStart}
              className={cn(
                "cursor-text text-sm text-zinc-50",
                task.completed && "line-through",
                isOverdue(task) && "text-red-300"
              )}
            >
              {task.title}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onPriorityChange(
                  task.priority === "high"
                    ? "medium"
                    : task.priority === "medium"
                      ? "low"
                      : "high"
                )
              }
              className="flex items-center gap-2 rounded-full border border-white/20 px-2 py-1 text-[11px] uppercase tracking-wider text-zinc-200"
            >
              <span className={cn("h-2 w-2 rounded-full", priorityClass[task.priority])} />
              {labels.priority[task.priority]}
            </button>
            <Input
              type="date"
              value={task.dueDate ?? ""}
              onChange={(event) => onDueDateChange(event.target.value)}
              onClick={(event) => openNativeDatePicker(event.currentTarget)}
              className="h-7 w-[160px] cursor-pointer select-none border-white/20 bg-black/20 px-2 text-xs"
            />
            {isDueToday(task) ? (
              <Badge className="border-transparent bg-white text-black">{labels.dueToday}</Badge>
            ) : null}
            {isOverdue(task) ? <Badge variant="destructive">{labels.overdue}</Badge> : null}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onEditStart}
            className="rounded p-1 text-zinc-300 transition hover:bg-white/10 hover:text-white"
            aria-label={labels.editTask}
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="rounded p-1 text-zinc-300 transition hover:bg-white/10 hover:text-red-300"
            aria-label={labels.deleteTask}
          >
            <Trash2 size={15} />
          </button>
          <button
            type="button"
            className={cn(
              "rounded p-1 text-zinc-300 transition hover:bg-white/10 hover:text-white",
              !draggable && "cursor-not-allowed opacity-40"
            )}
            aria-label={labels.dragTask}
            {...attributes}
            {...listeners}
            disabled={!draggable}
          >
            <GripVertical size={15} />
          </button>
        </div>
      </div>
    </motion.li>
  );
}

export function TodoApp() {
  const todayKey = format(new Date(), "yyyy-MM-dd");
  const [clockText, setClockText] = React.useState(format(new Date(), "HH:mm:ss"));
  const [hasStarted, setHasStarted] = React.useState(false);
  const [locale, setLocale] = React.useState<Locale>("en");
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [dailyMemos, setDailyMemos] = React.useState<Record<string, string>>({});
  const [dailyFortunes, setDailyFortunes] = React.useState<Record<string, string>>({});
  const [fortuneBirthDate, setFortuneBirthDate] = React.useState("");
  const [fortuneGender, setFortuneGender] = React.useState<FortuneGender>("female");
  const [fortuneDrawCounts, setFortuneDrawCounts] = React.useState<Record<string, number>>({});
  const [selectedMemoDate, setSelectedMemoDate] = React.useState(todayKey);
  const [memoDraft, setMemoDraft] = React.useState("");
  const [memoSavedAt, setMemoSavedAt] = React.useState<number | null>(null);
  const [filter, setFilter] = React.useState<Filter>("today");
  const [title, setTitle] = React.useState("");
  const [priority, setPriority] = React.useState<Priority>("high");
  const [dueDate, setDueDate] = React.useState(format(new Date(), "yyyy-MM-dd"));
  const [editId, setEditId] = React.useState<string | null>(null);
  const [editValue, setEditValue] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const memoTextareaRef = React.useRef<HTMLTextAreaElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 4 } })
  );

  React.useEffect(() => {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === "en" || raw === "ko") setLocale(raw);
  }, []);

  React.useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Task[];
      if (Array.isArray(parsed)) setTasks(parsed);
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  React.useEffect(() => {
    const raw = window.localStorage.getItem(MEMO_STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === "object") setDailyMemos(parsed);
    } catch {
      window.localStorage.removeItem(MEMO_STORAGE_KEY);
    }
  }, []);

  React.useEffect(() => {
    const raw = window.localStorage.getItem(FORTUNE_STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === "object") setDailyFortunes(parsed);
    } catch {
      window.localStorage.removeItem(FORTUNE_STORAGE_KEY);
    }
  }, []);

  React.useEffect(() => {
    const raw = window.localStorage.getItem(FORTUNE_PROFILE_STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { birthDate?: string; gender?: FortuneGender };
      if (parsed.birthDate && typeof parsed.birthDate === "string") setFortuneBirthDate(parsed.birthDate);
      if (parsed.gender === "female" || parsed.gender === "male" || parsed.gender === "other") {
        setFortuneGender(parsed.gender);
      }
    } catch {
      window.localStorage.removeItem(FORTUNE_PROFILE_STORAGE_KEY);
    }
  }, []);

  React.useEffect(() => {
    const raw = window.localStorage.getItem(FORTUNE_DRAW_STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, number>;
      if (parsed && typeof parsed === "object") setFortuneDrawCounts(parsed);
    } catch {
      window.localStorage.removeItem(FORTUNE_DRAW_STORAGE_KEY);
    }
  }, []);

  React.useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }, [tasks]);

  React.useEffect(() => {
    window.localStorage.setItem(MEMO_STORAGE_KEY, JSON.stringify(dailyMemos));
  }, [dailyMemos]);

  React.useEffect(() => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  }, [locale]);

  React.useEffect(() => {
    window.localStorage.setItem(FORTUNE_STORAGE_KEY, JSON.stringify(dailyFortunes));
  }, [dailyFortunes]);

  React.useEffect(() => {
    window.localStorage.setItem(
      FORTUNE_PROFILE_STORAGE_KEY,
      JSON.stringify({ birthDate: fortuneBirthDate, gender: fortuneGender })
    );
  }, [fortuneBirthDate, fortuneGender]);

  React.useEffect(() => {
    window.localStorage.setItem(FORTUNE_DRAW_STORAGE_KEY, JSON.stringify(fortuneDrawCounts));
  }, [fortuneDrawCounts]);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  React.useEffect(() => {
    let timeoutId: number | null = null;

    const syncClock = () => {
      setClockText(format(new Date(), "HH:mm:ss"));
      const now = Date.now();
      const delay = 1000 - (now % 1000);
      timeoutId = window.setTimeout(syncClock, delay);
    };

    syncClock();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        setClockText(format(new Date(), "HH:mm:ss"));
      }
    };

    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timeoutId) window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const activeTasks = sortByPriorityAndOrder(tasks.filter((task) => !task.completed));
  const completedTasks = sortByPriorityAndOrder(tasks.filter((task) => task.completed));

  const visibleActive = activeTasks.filter((task) => matchesFilter(task, filter));
  const visibleCompleted = completedTasks.filter((task) => matchesFilter(task, filter));

  const todayTasks = tasks.filter((task) => isDueToday(task));
  const todayDone = todayTasks.filter((task) => task.completed).length;
  const todayProgress = todayTasks.length ? Math.round((todayDone / todayTasks.length) * 100) : 0;
  const savedMemoDates = Object.keys(dailyMemos).sort((a, b) => b.localeCompare(a));
  const t = I18N[locale];
  const fortuneProfileKey = `${todayKey}:${locale}:${fortuneBirthDate || "unknown"}:${fortuneGender}`;
  const fortuneProfilePrompt =
    locale === "ko"
      ? "생년월일과 성별을 선택한 뒤 운세를 뽑아보세요."
      : "Select birth date and gender, then draw your fortune.";
  const todayFortune =
    dailyFortunes[fortuneProfileKey] ?? dailyFortunes[todayKey] ?? (fortuneBirthDate ? t.fortuneDefault : fortuneProfilePrompt);
  const canDrawFortune = Boolean(fortuneBirthDate);
  const filterLabels: Record<Filter, string> = {
    all: t.all,
    active: t.filterActive,
    completed: t.filterCompleted,
    today: t.today
  };
  const priorityLabels: Record<Priority, string> = {
    high: locale === "ko" ? "높음" : "high",
    medium: locale === "ko" ? "중간" : "medium",
    low: locale === "ko" ? "낮음" : "low"
  };

  function addTask() {
    const next = title.trim();
    if (!next) return;
    const nextDueDate = dueDate || null;
    const todayDate = format(new Date(), "yyyy-MM-dd");

    const newTask: Task = {
      id: crypto.randomUUID(),
      title: next,
      priority,
      dueDate: nextDueDate,
      completed: false,
      order: Date.now(),
      createdAt: Date.now()
    };
    setTasks((prev) => [newTask, ...prev]);
    if (nextDueDate === todayDate) {
      setFilter("today");
    } else {
      setFilter("all");
    }
    setTitle("");
    inputRef.current?.focus();
  }

  function updateTask(id: string, updater: (task: Task) => Task) {
    setTasks((prev) => prev.map((task) => (task.id === id ? updater(task) : task)));
  }

  function removeTask(id: string) {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const filteredIds = visibleActive.map((task) => task.id);
    const oldIndex = filteredIds.indexOf(String(active.id));
    const newIndex = filteredIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;

    const reorderedIds = arrayMove(filteredIds, oldIndex, newIndex);
    setTasks((prev) => {
      const map = new Map(reorderedIds.map((id, index) => [id, index + 1]));
      return prev.map((task) =>
        map.has(task.id) ? { ...task, order: (map.get(task.id) as number) * 100 } : task
      );
    });
  }

  function saveTodayMemo() {
    const nextMemo = memoDraft.trim();
    setDailyMemos((prev) => {
      if (!nextMemo) {
        const { [selectedMemoDate]: _, ...rest } = prev;
        return rest;
      }
      return {
        ...prev,
        [selectedMemoDate]: memoDraft
      };
    });
    setMemoSavedAt(Date.now());
    setMemoDraft("");
  }

  function deleteMemoByDate(date: string) {
    setDailyMemos((prev) => {
      const { [date]: _, ...rest } = prev;

      if (selectedMemoDate === date) {
        const fallbackDate = todayKey;
        setSelectedMemoDate(fallbackDate);
        setMemoDraft(rest[fallbackDate] ?? "");
        setMemoSavedAt(null);
        window.requestAnimationFrame(() => {
          memoTextareaRef.current?.focus();
        });
      }

      return rest;
    });
  }

  function openMemoForEdit(date: string) {
    setSelectedMemoDate(date);
    setMemoDraft(dailyMemos[date] ?? "");
    setMemoSavedAt(null);
    window.requestAnimationFrame(() => {
      memoTextareaRef.current?.focus();
      memoTextareaRef.current?.setSelectionRange(
        memoTextareaRef.current.value.length,
        memoTextareaRef.current.value.length
      );
    });
  }

  function changeSelectedMemoDate(date: string) {
    setSelectedMemoDate(date);
    setMemoDraft(dailyMemos[date] ?? "");
    setMemoSavedAt(null);
  }

  function drawTodayFortune() {
    if (!fortuneBirthDate) return;
    const nextDrawIndex = (fortuneDrawCounts[fortuneProfileKey] ?? -1) + 1;
    const fortune = generatePersonalFortune(
      locale,
      todayKey,
      fortuneBirthDate,
      fortuneGender,
      nextDrawIndex
    );
    setFortuneDrawCounts((prev) => ({
      ...prev,
      [fortuneProfileKey]: nextDrawIndex
    }));
    setDailyFortunes((prev) => ({
      ...prev,
      [fortuneProfileKey]: fortune
    }));
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-black text-zinc-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(255,255,255,0.2),transparent_40%),radial-gradient(circle_at_80%_0%,rgba(200,0,0,0.25),transparent_30%),linear-gradient(180deg,#121212_0%,#040404_100%)]" />
      <AnimatePresence mode="wait">
        {!hasStarted ? (
          <motion.section
            key="hero"
            initial={{ opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            className="relative flex min-h-screen items-center justify-center px-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: "easeOut", delay: 0.08 }}
              className="flex w-full max-w-6xl flex-col items-center text-center"
            >
              <p className="mb-4 font-heading text-xs uppercase tracking-[0.45em] text-zinc-300">PSWK DEV</p>
              <h1 className="font-heading text-[20vw] uppercase leading-[0.85] tracking-[0.08em] text-zinc-100 drop-shadow-[0_0_22px_rgba(255,255,255,0.22)] md:text-[10.5rem]">
                FLOWTODO
              </h1>
              <p className="mt-6 max-w-xl text-sm text-zinc-300 md:text-base">
                {locale === "ko"
                  ? "오늘의 흐름을 정리하고 시작하세요."
                  : "Build momentum for your day, then move with flow."}
              </p>
              <Button
                type="button"
                onClick={() => setHasStarted(true)}
                className="mt-8 h-11 rounded-full bg-white px-8 text-xs font-semibold uppercase tracking-[0.2em] text-black hover:bg-zinc-100"
              >
                START
              </Button>
            </motion.div>
          </motion.section>
        ) : (
          <motion.div
            key="main"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.42, ease: "easeOut" }}
            className="relative"
          >
            <section className="relative mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <header className="relative animate-fade-in-up border-b border-white/15 pb-7">
          <div className="mb-10 flex items-center justify-between">
            <p className="font-heading text-sm uppercase tracking-[0.3em] text-zinc-300">FlowTodo</p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={locale === "en" ? "default" : "outline"}
                onClick={() => setLocale("en")}
                className={cn(
                  "h-7 rounded-full px-3 text-[11px] uppercase",
                  locale === "en" ? "bg-white text-black" : "border-white/30 text-zinc-300"
                )}
              >
                {t.labelEn}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={locale === "ko" ? "default" : "outline"}
                onClick={() => setLocale("ko")}
                className={cn(
                  "h-7 rounded-full px-3 text-[11px] uppercase",
                  locale === "ko" ? "bg-white text-black" : "border-white/30 text-zinc-300"
                )}
              >
                {t.labelKo}
              </Button>
              <p className="font-heading text-xs uppercase tracking-[0.3em] text-zinc-300">PSWK DEV</p>
            </div>
          </div>
          <div className="relative">
            <h1 className="font-heading text-4xl uppercase leading-none tracking-tight md:text-6xl">
              Drive your day.
              <br />
              Complete with flow.
            </h1>
            <div className="pointer-events-none mt-2 flex justify-end md:absolute md:bottom-0 md:right-0 md:mt-0 md:w-[360px] md:aspect-[16/9]">
              <p className="font-digital text-4xl tabular-nums tracking-[0.02em] text-zinc-100/90 drop-shadow-[0_0_14px_rgba(255,255,255,0.35)] md:absolute md:bottom-0 md:right-0 md:text-7xl">
                {clockText}
              </p>
            </div>
          </div>
          <p className="mt-4 max-w-2xl text-sm text-zinc-300 md:text-base">
            {t.capture}
          </p>
        </header>

        <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
          <Card className="border-white/20 bg-zinc-950/60">
            <CardHeader className="pb-4">
              <CardTitle className="font-heading text-2xl uppercase tracking-wide">{t.quickAdd}</CardTitle>
              <CardDescription>{t.quickAddDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 md:grid-cols-[1fr_auto]">
                <Input
                  ref={inputRef}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") addTask();
                    if (event.key === "Escape") setTitle("");
                  }}
                  placeholder={locale === "ko" ? "오늘 할 일을 입력하세요" : "Type your next task for today"}
                  className="h-11 border-white/25 bg-black/30 text-zinc-100 placeholder:text-zinc-500"
                />
                <Button
                  onClick={addTask}
                  className="h-11 gap-2 rounded-md bg-white text-black hover:bg-zinc-100"
                >
                  <Plus size={16} />
                  {t.add}
                </Button>
              </div>
              <div className="grid gap-2 md:grid-cols-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-widest text-zinc-400">{t.priority}</span>
                  <div className="flex gap-2">
                    {(["high", "medium", "low"] as Priority[]).map((item) => (
                      <Button
                        key={item}
                        type="button"
                        variant={priority === item ? "default" : "outline"}
                        size="sm"
                        onClick={() => setPriority(item)}
                        className={cn(
                          "h-8 rounded-full border-white/30 px-3 text-xs uppercase",
                          priority === item ? "bg-white text-black" : "text-zinc-200"
                        )}
                      >
                        {priorityLabels[item]}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-widest text-zinc-400">{t.dueDate}</span>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                    onClick={(event) => openNativeDatePicker(event.currentTarget)}
                    className="h-8 cursor-pointer select-none border-white/25 bg-black/20 px-2 text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-white/20 bg-zinc-950/60">
            <CardHeader className="pb-4">
              <CardTitle className="font-heading text-2xl uppercase tracking-wide">{t.todayProgress}</CardTitle>
              <CardDescription>{t.todayProgressDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Progress value={todayProgress} className="h-2 bg-zinc-700" />
              <p className="text-sm text-zinc-300">
                {todayDone} / {todayTasks.length} {t.tasksCompletedSuffix} ({todayProgress}%)
              </p>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg border border-white/20 bg-black/30 p-3">
                  <p className="text-xs uppercase tracking-widest text-zinc-400">{t.active}</p>
                  <p className="font-heading text-2xl">{activeTasks.length}</p>
                </div>
                <div className="rounded-lg border border-white/20 bg-black/30 p-3">
                  <p className="text-xs uppercase tracking-widest text-zinc-400">{t.completed}</p>
                  <p className="font-heading text-2xl">{completedTasks.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          {(["all", "active", "completed", "today"] as Filter[]).map((item) => (
            <Button
              key={item}
              variant={filter === item ? "default" : "ghost"}
              size="sm"
              onClick={() => setFilter(item)}
              className={cn(
                "rounded-full px-4 uppercase tracking-wider",
                filter === item ? "bg-white text-black hover:bg-zinc-100" : "text-zinc-300"
              )}
            >
              {filterLabels[item]}
            </Button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.section
            key={filter}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="grid gap-5 lg:grid-cols-2"
          >
            <Card className="border-white/20 bg-zinc-950/60">
              <CardHeader className="pb-4">
                <CardTitle className="font-heading text-xl uppercase">{t.activeTasks}</CardTitle>
              </CardHeader>
              <CardContent>
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                  <SortableContext
                    items={visibleActive.map((task) => task.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul className="space-y-3">
                      <AnimatePresence initial={false}>
                        {visibleActive.map((task) => (
                          <SortableTaskItem
                            labels={{
                              markActive: t.markActive,
                              markComplete: t.markComplete,
                              dueToday: t.dueToday,
                              overdue: t.overdue,
                              editTask: t.editTask,
                              deleteTask: t.deleteTask,
                              dragTask: t.dragTask,
                              priority: priorityLabels
                            }}
                            key={task.id}
                            task={task}
                            isEditing={editId === task.id}
                            editValue={editValue}
                            onEditValue={setEditValue}
                            onEditStart={() => {
                              setEditId(task.id);
                              setEditValue(task.title);
                            }}
                            onEditCancel={() => {
                              setEditId(null);
                              setEditValue("");
                            }}
                            onEditSave={() => {
                              const next = editValue.trim();
                              if (next) updateTask(task.id, (current) => ({ ...current, title: next }));
                              setEditId(null);
                              setEditValue("");
                            }}
                            onToggleComplete={() =>
                              updateTask(task.id, (current) => ({ ...current, completed: !current.completed }))
                            }
                            onDelete={() => removeTask(task.id)}
                            onPriorityChange={(next) =>
                              updateTask(task.id, (current) => ({ ...current, priority: next }))
                            }
                            onDueDateChange={(next) =>
                              updateTask(task.id, (current) => ({ ...current, dueDate: next || null }))
                            }
                            draggable
                          />
                        ))}
                      </AnimatePresence>
                    </ul>
                  </SortableContext>
                </DndContext>
                {visibleActive.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-white/20 p-6 text-center text-sm text-zinc-400">
                    {t.noActive}
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border-white/20 bg-zinc-950/60">
              <CardHeader className="pb-4">
                <CardTitle className="font-heading text-xl uppercase">{t.completedTasks}</CardTitle>
              </CardHeader>
              <CardContent>
                <DndContext sensors={sensors} collisionDetection={closestCenter}>
                  <SortableContext
                    items={visibleCompleted.map((task) => task.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul className="space-y-3">
                      <AnimatePresence initial={false}>
                        {visibleCompleted.map((task) => (
                      <SortableTaskItem
                        labels={{
                          markActive: t.markActive,
                          markComplete: t.markComplete,
                          dueToday: t.dueToday,
                          overdue: t.overdue,
                          editTask: t.editTask,
                          deleteTask: t.deleteTask,
                          dragTask: t.dragTask,
                          priority: priorityLabels
                        }}
                        key={task.id}
                        task={task}
                            isEditing={editId === task.id}
                            editValue={editValue}
                            onEditValue={setEditValue}
                            onEditStart={() => {
                              setEditId(task.id);
                              setEditValue(task.title);
                            }}
                            onEditCancel={() => {
                              setEditId(null);
                              setEditValue("");
                            }}
                            onEditSave={() => {
                              const next = editValue.trim();
                              if (next) updateTask(task.id, (current) => ({ ...current, title: next }));
                              setEditId(null);
                              setEditValue("");
                            }}
                            onToggleComplete={() =>
                              updateTask(task.id, (current) => ({ ...current, completed: !current.completed }))
                            }
                            onDelete={() => removeTask(task.id)}
                            onPriorityChange={(next) =>
                              updateTask(task.id, (current) => ({ ...current, priority: next }))
                            }
                            onDueDateChange={(next) =>
                              updateTask(task.id, (current) => ({ ...current, dueDate: next || null }))
                            }
                            draggable={false}
                          />
                        ))}
                      </AnimatePresence>
                    </ul>
                  </SortableContext>
                </DndContext>
                {visibleCompleted.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-white/20 p-6 text-center text-sm text-zinc-400">
                    {t.noCompleted}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </motion.section>
        </AnimatePresence>

        <Card className="border-white/20 bg-zinc-950/60">
          <CardHeader className="pb-4">
            <CardTitle className="font-heading text-2xl uppercase tracking-wide">{t.todayFortune}</CardTitle>
            <CardDescription>
              {t.fortuneDescPrefix} {todayKey}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 md:grid-cols-2">
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-widest text-zinc-400">
                  {locale === "ko" ? "생년월일" : "Birth Date"}
                </p>
                <Input
                  type="date"
                  value={fortuneBirthDate}
                  onChange={(event) => setFortuneBirthDate(event.target.value)}
                  onClick={(event) => openNativeDatePicker(event.currentTarget)}
                  className="h-9 cursor-pointer select-none border-white/25 bg-black/20 px-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-widest text-zinc-400">
                  {locale === "ko" ? "성별" : "Gender"}
                </p>
                <select
                  value={fortuneGender}
                  onChange={(event) => setFortuneGender(event.target.value as FortuneGender)}
                  className="h-9 w-full rounded-md border border-white/25 bg-black/20 px-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="female">{locale === "ko" ? "여성" : "Female"}</option>
                  <option value="male">{locale === "ko" ? "남성" : "Male"}</option>
                  <option value="other">{locale === "ko" ? "기타/선택 안 함" : "Other / Prefer not to say"}</option>
                </select>
              </div>
            </div>
            <motion.p
              key={todayFortune}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="rounded-lg border border-white/15 bg-black/25 p-4 text-sm text-zinc-200"
            >
              {todayFortune}
            </motion.p>
            <Button
              type="button"
              onClick={drawTodayFortune}
              disabled={!canDrawFortune}
              size="sm"
              className="h-9 rounded-md bg-white px-4 text-black hover:bg-zinc-100 disabled:bg-zinc-500 disabled:text-zinc-200"
            >
              {canDrawFortune ? t.drawFortune : locale === "ko" ? "생년월일을 먼저 선택하세요" : "Select birth date first"}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-white/20 bg-zinc-950/60">
          <CardHeader className="pb-4">
            <CardTitle className="font-heading text-2xl uppercase tracking-wide">{t.memoArchive}</CardTitle>
            <CardDescription>{t.memoArchiveDesc}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs uppercase tracking-widest text-zinc-400">{t.memoDate}</span>
                <Input
                  type="date"
                  value={selectedMemoDate}
                  onChange={(event) => changeSelectedMemoDate(event.target.value)}
                  onClick={(event) => openNativeDatePicker(event.currentTarget)}
                  className="h-8 w-[170px] cursor-pointer select-none border-white/25 bg-black/20 px-2 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openMemoForEdit(todayKey)}
                  className="h-8 border-white/30 text-zinc-200"
                >
                  {t.goToday}
                </Button>
                <Badge variant="outline" className="border-white/30 text-zinc-300">
                  {t.editing} {selectedMemoDate}
                </Badge>
              </div>
              <textarea
                ref={memoTextareaRef}
                value={memoDraft}
                onChange={(event) => setMemoDraft(event.target.value)}
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                    event.preventDefault();
                    saveTodayMemo();
                  }
                }}
                placeholder={t.memoPlaceholder}
                className="min-h-[178px] w-full resize-none rounded-md border border-white/20 bg-black/30 p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-400">
                  {memoSavedAt
                    ? `${locale === "ko" ? "저장 시각" : "Saved at"} ${format(new Date(memoSavedAt), "HH:mm:ss")}`
                    : t.notSavedYet}
                </p>
                <Button
                  type="button"
                  onClick={saveTodayMemo}
                  size="sm"
                  className="h-8 rounded-md bg-white px-3 text-black hover:bg-zinc-100"
                >
                  {t.saveMemo}
                </Button>
              </div>
            </div>
            <div className="space-y-3">
              <div className="flex h-8 items-center">
                <p className="text-xs uppercase tracking-widest text-zinc-400">{t.savedDates}</p>
              </div>
              <div className="max-h-[260px] space-y-2 overflow-auto pr-1">
                {savedMemoDates.length > 0 ? (
                  savedMemoDates.map((date) => (
                    <div
                      key={date}
                      className={cn(
                        "flex items-start gap-2 rounded-md border border-white/15 bg-black/20 p-2 transition hover:bg-white/10",
                        selectedMemoDate === date && "border-white/40 bg-white/10"
                      )}
                    >
                      <button type="button" onClick={() => openMemoForEdit(date)} className="flex-1 text-left">
                        <p className="text-xs font-semibold tracking-wide text-zinc-200">{date}</p>
                        <p className="line-clamp-2 text-xs text-zinc-400">{dailyMemos[date]}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMemoByDate(date)}
                        className="rounded p-1 text-zinc-300 transition hover:bg-white/10 hover:text-red-300"
                        aria-label={`Delete memo for ${date}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="rounded-md border border-dashed border-white/20 p-3 text-xs text-zinc-400">
                    {t.noSavedMemos}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
            </section>
            <p className="relative pb-6 text-center text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              @PSWK DEV COPYRIGHT
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

