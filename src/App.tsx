import React, { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useNavigate, useParams, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useForm, Controller } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { motion, AnimatePresence } from 'framer-motion'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Calendar as BigCalendar, dateFnsLocalizer, Views, type View, type Event } from 'react-big-calendar'
import { format, parse, startOfWeek, getDay, addDays, parseISO, isToday, isPast, endOfWeek, eachDayOfInterval, isWithinInterval } from 'date-fns'
import { enUS } from 'date-fns/locale/en-US'
import {
  LayoutDashboard, Sun, CalendarDays, FolderKanban, Star, CheckCircle2, Archive, Hash, Settings,
  Search, Filter, Plus, Menu, PanelLeft, X, Clock3, Inbox, AlertCircle, ChevronLeft, ChevronRight,
  MoreHorizontal, Trash2, Pencil, Moon, Monitor, MessageSquare, Paperclip, ListChecks, GripVertical,
  Sparkles, Target, Rocket, BookOpen, Heart, Briefcase, Circle, PauseCircle, Ban, PlayCircle, CalendarClock,
  Workflow, GitBranch, Copy, Link as LinkIcon, ExternalLink, FolderInput, Tag as TagIcon, Maximize2, Minus, ZoomIn
} from 'lucide-react'
import { createPortal } from 'react-dom'

/* ============================================================
   Types
   ============================================================ */
type Status = 'not_started' | 'planned' | 'in_progress' | 'waiting' | 'blocked' | 'done' | 'cancelled'
type Priority = 'low' | 'medium' | 'high' | 'urgent'
type Category = 'work' | 'personal' | 'errands' | 'health' | 'learning' | 'finance' | 'social' | 'other'
type Tag = { id: string; name: string; color: string }
type Project = { id: string; name: string; icon: string; color: string; favorite?: boolean; parentId?: string; documentation: string; description?: string; order: number }
type Task = {
  id: string; title: string; description?: string; status: Status; priority: Priority; category: Category;
  projectId?: string; parentId?: string; tags: string[]; dueDate?: string; startDate?: string; time?: string;
  estimatedMinutes?: number; favorite?: boolean;
  checklist: { id: string; text: string; done: boolean }[];
  comments: { id: string; author: string; text: string; createdAt: string }[];
  attachments: { id: string; name: string; size: number }[];
  activity: { id: string; type: string; message: string; createdAt: string; by: string }[];
  archived?: boolean; createdAt: string; updatedAt: string; completedAt?: string; order: number
}
type FlowNode = { id: string; taskId: string; x: number; y: number }
type FlowEdge = { id: string; from: string; to: string } // from/to are FlowNode ids
type Flow = { id: string; name: string; detail: string; nodes: FlowNode[]; edges: FlowEdge[]; createdAt: string; updatedAt: string }
type Bootstrap = { tasks: Task[]; projects: Project[]; tags: Tag[]; flows?: Flow[] }

/* ============================================================
   Constants / Seed
   ============================================================ */
const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#ec4899', '#14b8a6']
const statusMeta: Record<Status, { label: string; color: string; dot: string; hex: string; icon: React.ComponentType<{ className?: string }> }> = {
  not_started: { label: 'Not Started', color: 'text-zinc-500', dot: 'bg-zinc-400', hex: '#a1a1aa', icon: Circle },
  planned: { label: 'Planned', color: 'text-sky-600', dot: 'bg-sky-500', hex: '#0ea5e9', icon: CalendarClock },
  in_progress: { label: 'In Progress', color: 'text-amber-600', dot: 'bg-amber-500', hex: '#f59e0b', icon: PlayCircle },
  waiting: { label: 'Waiting', color: 'text-violet-600', dot: 'bg-violet-500', hex: '#8b5cf6', icon: PauseCircle },
  blocked: { label: 'Blocked', color: 'text-rose-600', dot: 'bg-rose-500', hex: '#f43f5e', icon: Ban },
  done: { label: 'Done', color: 'text-emerald-600', dot: 'bg-emerald-500', hex: '#10b981', icon: CheckCircle2 },
  cancelled: { label: 'Cancelled', color: 'text-zinc-500', dot: 'bg-zinc-400', hex: '#a1a1aa', icon: X },
}
const priorityMeta: Record<Priority, { label: string; color: string; hex: string; rank: number }> = {
  low: { label: 'Low', color: 'text-zinc-500', hex: '#71717a', rank: 1 },
  medium: { label: 'Medium', color: 'text-sky-600', hex: '#0ea5e9', rank: 2 },
  high: { label: 'High', color: 'text-amber-600', hex: '#f59e0b', rank: 3 },
  urgent: { label: 'Urgent', color: 'text-rose-600', hex: '#f43f5e', rank: 4 },
}
const iconMap: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = { Rocket, Target, BookOpen, Heart, Briefcase, FolderKanban }
const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/today', label: 'Today', icon: Sun },
  { to: '/upcoming', label: 'Upcoming', icon: Inbox },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/all-tasks', label: 'All tasks', icon: ListChecks },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/taskflow', label: 'TaskFlow', icon: Workflow },
  { to: '/favorites', label: 'Favorites', icon: Star },
  { to: '/completed', label: 'Completed', icon: CheckCircle2 },
  { to: '/archive', label: 'Archive', icon: Archive },
  { to: '/tags', label: 'Tags', icon: Hash },
  { to: '/settings', label: 'Settings', icon: Settings },
]
const todayStr = format(new Date(), 'yyyy-MM-dd')
const d = (n: number) => format(addDays(new Date(), n), 'yyyy-MM-dd')
const nowIso = () => new Date().toISOString()

const boot: Bootstrap = {
  tags: [
    { id: 'design', name: 'design', color: '#8b5cf6' },
    { id: 'frontend', name: 'frontend', color: '#0ea5e9' },
    { id: 'bug', name: 'bug', color: '#ef4444' },
    { id: 'meeting', name: 'meeting', color: '#6366f1' },
    { id: 'review', name: 'review', color: '#ec4899' },
  ],
  projects: [
    { id: 'orbit', name: 'Orbit Redesign', icon: 'Rocket', color: '#6366f1', favorite: true, description: 'Q3 product refresh', documentation: '# Orbit Redesign\n\n## Goals\n- Calm\n- Fast\n- Readable\n\n## Notes\n- [x] Dashboard IA\n- [ ] Calendar interactions\n- [ ] Mobile polish\n\n> The app should feel like a calm command center.', order: 0 },
    { id: 'mobile', name: 'Mobile App', icon: 'Target', color: '#0ea5e9', parentId: 'orbit', documentation: '# Mobile\n\nNative shell and offline polish.', order: 1 },
    { id: 'learning', name: 'Learning', icon: 'BookOpen', color: '#f59e0b', documentation: '# Learning\n\nBooks, courses, experiments.', order: 2 },
    { id: 'personal', name: 'Personal', icon: 'Heart', color: '#f43f5e', favorite: true, documentation: '# Personal\n\nLife admin and side quests.', order: 3 },
  ],
  tasks: [
    { id: '1', title: 'Design new dashboard layout', description: 'Explore Linear and Vercel density patterns.', status: 'in_progress', priority: 'high', category: 'work', projectId: 'orbit', tags: ['design', 'frontend'], dueDate: todayStr, time: '14:00', estimatedMinutes: 120, favorite: true, checklist: [{ id: 'c1', text: 'Wireframes', done: true }, { id: 'c2', text: 'Spacing system', done: false }], comments: [{ id: 'cm1', author: 'Alex', text: 'Try a denser variant.', createdAt: nowIso() }], attachments: [{ id: 'a1', name: 'moodboard.fig', size: 324000 }], activity: [{ id: 'ac1', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 0 },
    { id: '2', title: 'Weekly standup', status: 'planned', priority: 'medium', category: 'work', projectId: 'orbit', tags: ['meeting'], dueDate: todayStr, time: '10:00', estimatedMinutes: 30, favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac2', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 1 },
    { id: '3', title: 'Review PR #482', status: 'not_started', priority: 'urgent', category: 'work', projectId: 'orbit', tags: ['review', 'frontend'], dueDate: todayStr, time: '16:30', estimatedMinutes: 45, favorite: true, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac3', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 2 },
    { id: '4', title: 'Refactor task store', status: 'in_progress', priority: 'medium', category: 'work', projectId: 'orbit', tags: ['frontend'], dueDate: d(1), estimatedMinutes: 180, favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac4', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 3 },
    { id: '5', title: 'Fix calendar overflow bug', status: 'blocked', priority: 'high', category: 'work', projectId: 'orbit', tags: ['bug'], dueDate: d(-1), estimatedMinutes: 60, favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac5', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 4 },
    { id: '6', title: 'Build mobile shell prototype', status: 'in_progress', priority: 'high', category: 'work', projectId: 'mobile', tags: ['frontend'], dueDate: d(4), estimatedMinutes: 480, favorite: false, checklist: [{ id: 'm1', text: 'Choose framework', done: true }, { id: 'm2', text: 'Offline cache', done: false }], comments: [], attachments: [], activity: [{ id: 'ac6', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 5 },
    { id: '7', title: 'Navigation spec', status: 'planned', priority: 'medium', category: 'work', projectId: 'mobile', parentId: '6', tags: ['frontend'], dueDate: d(2), estimatedMinutes: 60, favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac7', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 6 },
    { id: '8', title: 'Read A Philosophy of Software Design', status: 'in_progress', priority: 'low', category: 'learning', projectId: 'learning', tags: [], dueDate: d(5), estimatedMinutes: 240, favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac8', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 7 },
    { id: '9', title: 'Buy groceries', status: 'not_started', priority: 'low', category: 'errands', projectId: 'personal', tags: [], dueDate: todayStr, time: '18:00', estimatedMinutes: 45, favorite: false, checklist: [{ id: 'g1', text: 'Oat milk', done: false }, { id: 'g2', text: 'Olive oil', done: false }], comments: [], attachments: [], activity: [{ id: 'ac9', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 8 },
    { id: '10', title: 'Coffee with Maya', status: 'planned', priority: 'low', category: 'social', projectId: 'personal', tags: [], dueDate: d(1), time: '15:30', estimatedMinutes: 60, favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac10', type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 9 },
    { id: '11', title: 'Run 5K', status: 'done', priority: 'low', category: 'health', projectId: 'personal', tags: [], dueDate: d(-1), estimatedMinutes: 40, completedAt: nowIso(), favorite: false, checklist: [], comments: [], attachments: [], activity: [{ id: 'ac11', type: 'completed', message: 'Task completed', createdAt: nowIso(), by: 'You' }], createdAt: nowIso(), updatedAt: nowIso(), order: 10 },
  ],
  flows: [
    {
      id: 'flow-launch',
      name: 'Orbit launch flow',
      detail: 'How design → build → review → ship hangs together for the Orbit redesign.',
      nodes: [
        { id: 'fn1', taskId: '1', x: 60, y: 80 },
        { id: 'fn2', taskId: '4', x: 320, y: 80 },
        { id: 'fn3', taskId: '6', x: 580, y: 40 },
        { id: 'fn4', taskId: '7', x: 580, y: 160 },
        { id: 'fn5', taskId: '3', x: 840, y: 80 },
      ],
      edges: [
        { id: 'fe1', from: 'fn1', to: 'fn2' },
        { id: 'fe2', from: 'fn2', to: 'fn3' },
        { id: 'fe3', from: 'fn2', to: 'fn4' },
        { id: 'fe4', from: 'fn3', to: 'fn5' },
        { id: 'fe5', from: 'fn4', to: 'fn5' },
      ],
      createdAt: nowIso(), updatedAt: nowIso(),
    },
  ],
}

const localizer = dateFnsLocalizer({ format, parse, startOfWeek: (dt: Date) => startOfWeek(dt, { weekStartsOn: 1 }), getDay, locales: { 'en-US': enUS } })
const cn = (...x: (string | false | undefined | null)[]) => x.filter(Boolean).join(' ')

const useMedia = (q: string) => {
  const [m, set] = useState(typeof window !== 'undefined' ? window.matchMedia(q).matches : false)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const h = (e: MediaQueryListEvent) => set(e.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [q])
  return m
}

const parseNL = (txt: string) => {
  let title = txt.trim(), dueDate: string | undefined, time: string | undefined, priority: Priority | undefined
  if (/tomorrow/i.test(title)) { dueDate = d(1); title = title.replace(/tomorrow/i, '').trim() }
  if (/today/i.test(title)) { dueDate = todayStr; title = title.replace(/today/i, '').trim() }
  const tm = title.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i)
  if (tm) {
    let h = +tm[1], m = +(tm[2] || 0)
    if (tm[3].toLowerCase() === 'pm' && h < 12) h += 12
    if (tm[3].toLowerCase() === 'am' && h === 12) h = 0
    time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    title = title.replace(tm[0], '').trim()
  }
  if (/!high|!p2/i.test(title)) { priority = 'high'; title = title.replace(/!high|!p2/i, '').trim() }
  if (/!urgent|!p1/i.test(title)) { priority = 'urgent'; title = title.replace(/!urgent|!p1/i, '').trim() }
  return { title: title || txt, dueDate, time, priority }
}

/* ============================================================
   Stores
   ============================================================ */
type FilterState = { search: string; projectIds: string[]; statuses: Status[]; priorities: Priority[]; tags: string[]; favoriteOnly: boolean }
const baseFilter: FilterState = { search: '', projectIds: [], statuses: [], priorities: [], tags: [], favoriteOnly: false }

const useUI = create<{
  sidebar: boolean; mobileNav: boolean; details: boolean; selected: string | null;
  quick: boolean; command: boolean; filters: boolean;
  theme: 'light' | 'dark' | 'system'; sidebarW: number; detailsW: number;
  set: (p: Partial<any>) => void
}>()(persist(
  (set) => ({
    sidebar: true, mobileNav: false, details: false, selected: null,
    quick: false, command: false, filters: false,
    theme: 'system', sidebarW: 280, detailsW: 380,
    set: (p) => set(p),
  }),
  { name: 'orbit-ui' }
))

const useData = create<{
  booted: boolean; tasks: Task[]; projects: Project[]; tags: Tag[]; flows: Flow[]; filters: FilterState;
  hydrate: (b: Bootstrap) => void;
  setFilters: (p: Partial<FilterState>) => void; resetFilters: () => void;
  addTask: (p: Partial<Task> & { title: string }) => void;
  updateTask: (id: string, p: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  toggleDone: (id: string) => void;
  toggleFav: (id: string) => void;
  archiveTask: (id: string) => void;
  duplicateTask: (id: string) => void;
  moveTaskToProject: (id: string, projectId: string | undefined) => void;
  reorder: (ids: string[]) => void;
  addProject: (name: string) => void;
  updateProject: (id: string, p: Partial<Project>) => void;
  duplicateProject: (id: string) => void;
  deleteProject: (id: string) => void;
  toggleProjectFav: (id: string) => void;
  archiveProject: (id: string) => void;
  reorderProjects: (ids: string[]) => void;
  addTag: (name: string, color?: string) => void;
  updateTag: (id: string, p: Partial<Tag>) => void;
  deleteTag: (id: string) => void;
  addFlow: (name: string, detail?: string) => string;
  updateFlow: (id: string, p: Partial<Flow>) => void;
  deleteFlow: (id: string) => void;
  addTaskToFlow: (flowId: string, taskId: string, x?: number, y?: number) => void;
  removeNodeFromFlow: (flowId: string, nodeId: string) => void;
  updateFlowNode: (flowId: string, nodeId: string, p: Partial<FlowNode>) => void;
  addFlowEdge: (flowId: string, from: string, to: string) => void;
  removeFlowEdge: (flowId: string, edgeId: string) => void;
}>()(persist(
  (set, get) => ({
    booted: false, tasks: [], projects: [], tags: [], flows: [], filters: baseFilter,
    hydrate: (b) => set(s => s.booted ? s : { booted: true, tasks: b.tasks, projects: b.projects, tags: b.tags, flows: b.flows || [] }),
    setFilters: (p) => set(s => ({ filters: { ...s.filters, ...p } })),
    resetFilters: () => set({ filters: baseFilter }),
    addTask: (p) => set(s => ({
      tasks: [{
        id: String(Date.now()), title: p.title,
        status: p.status ?? 'not_started', priority: p.priority ?? 'medium', category: p.category ?? 'work',
        projectId: p.projectId, parentId: p.parentId, tags: p.tags ?? [],
        dueDate: p.dueDate, startDate: p.startDate, time: p.time,
        estimatedMinutes: p.estimatedMinutes ?? 60, favorite: p.favorite ?? false,
        description: p.description, checklist: p.checklist ?? [], comments: p.comments ?? [], attachments: p.attachments ?? [],
        activity: [{ id: 'a' + Date.now(), type: 'created', message: 'Task created', createdAt: nowIso(), by: 'You' }],
        createdAt: nowIso(), updatedAt: nowIso(), completedAt: undefined, order: s.tasks.length,
      }, ...s.tasks]
    })),
    updateTask: (id, p) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, ...p, updatedAt: nowIso() } : t) })),
    deleteTask: (id) => set(s => ({ tasks: s.tasks.filter(t => t.id !== id && t.parentId !== id) })),
    toggleDone: (id) => set(s => ({
      tasks: s.tasks.map(t => t.id === id
        ? { ...t, status: t.status === 'done' ? 'not_started' : 'done', completedAt: t.status === 'done' ? undefined : nowIso(), updatedAt: nowIso() }
        : t)
    })),
    toggleFav: (id) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, favorite: !t.favorite } : t) })),
    archiveTask: (id) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, archived: !t.archived, updatedAt: nowIso() } : t) })),
    moveTaskToProject: (id, projectId) => set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, projectId, updatedAt: nowIso() } : t) })),
    duplicateTask: (id) => { const t = get().tasks.find(x => x.id === id); if (!t) return; get().addTask({ ...t, title: t.title + ' (copy)', status: 'not_started' }) },
    reorder: (ids) => set(s => ({ tasks: [...s.tasks].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) })),
    addProject: (name) => set(s => ({
      projects: [...s.projects, {
        id: 'p' + Date.now(), name, icon: 'FolderKanban',
        color: colors[s.projects.length % colors.length],
        documentation: '# ' + name + '\n\nStart writing…', order: s.projects.length,
      }]
    })),
    updateProject: (id, p) => set(s => ({ projects: s.projects.map(x => x.id === id ? { ...x, ...p } : x) })),
    duplicateProject: (id) => { const p = get().projects.find(x => x.id === id); if (!p) return; const newId = 'p' + Date.now(); set(s => ({ projects: [...s.projects, { ...p, id: newId, name: p.name + ' (copy)', order: s.projects.length }] })) },
    deleteProject: (id) => set(s => ({
      projects: s.projects.filter(p => p.id !== id),
      tasks: s.tasks.map(t => t.projectId === id ? { ...t, projectId: undefined } : t)
    })),
    toggleProjectFav: (id) => set(s => ({ projects: s.projects.map(p => p.id === id ? { ...p, favorite: !p.favorite } : p) })),
    archiveProject: (id) => set(s => ({ projects: s.projects.map(p => p.id === id ? { ...p, favorite: false } : p), tasks: s.tasks.map(t => t.projectId === id ? { ...t, archived: true } : t) })),
    reorderProjects: (ids) => set(s => ({ projects: [...s.projects].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) })),
    addTag: (name, color) => set(s => ({ tags: [...s.tags, { id: 't' + Date.now(), name, color: color || colors[s.tags.length % colors.length] }] })),
    updateTag: (id, p) => set(s => ({ tags: s.tags.map(t => t.id === id ? { ...t, ...p } : t) })),
    deleteTag: (id) => set(s => ({
      tags: s.tags.filter(t => t.id !== id),
      tasks: s.tasks.map(t => ({ ...t, tags: t.tags.filter(tg => tg !== id) }))
    })),
    addFlow: (name, detail) => {
      const id = 'f' + Date.now()
      set(s => ({ flows: [...s.flows, { id, name, detail: detail || '', nodes: [], edges: [], createdAt: nowIso(), updatedAt: nowIso() }] }))
      return id
    },
    updateFlow: (id, p) => set(s => ({ flows: s.flows.map(f => f.id === id ? { ...f, ...p, updatedAt: nowIso() } : f) })),
    deleteFlow: (id) => set(s => ({ flows: s.flows.filter(f => f.id !== id) })),
    addTaskToFlow: (flowId, taskId, x, y) => set(s => ({
      flows: s.flows.map(f => f.id === flowId ? {
        ...f,
        nodes: f.nodes.some(n => n.taskId === taskId) ? f.nodes : [...f.nodes, { id: 'n' + Date.now() + Math.random().toString(36).slice(2,6), taskId, x: x ?? (60 + (f.nodes.length % 4) * 220), y: y ?? (60 + Math.floor(f.nodes.length / 4) * 100) }],
        updatedAt: nowIso(),
      } : f)
    })),
    removeNodeFromFlow: (flowId, nodeId) => set(s => ({
      flows: s.flows.map(f => f.id === flowId ? {
        ...f,
        nodes: f.nodes.filter(n => n.id !== nodeId),
        edges: f.edges.filter(e => e.from !== nodeId && e.to !== nodeId),
        updatedAt: nowIso(),
      } : f)
    })),
    updateFlowNode: (flowId, nodeId, p) => set(s => ({
      flows: s.flows.map(f => f.id === flowId ? {
        ...f, nodes: f.nodes.map(n => n.id === nodeId ? { ...n, ...p } : n), updatedAt: nowIso(),
      } : f)
    })),
    addFlowEdge: (flowId, from, to) => set(s => ({
      flows: s.flows.map(f => f.id === flowId ? {
        ...f,
        edges: from === to || f.edges.some(e => e.from === from && e.to === to) ? f.edges : [...f.edges, { id: 'e' + Date.now() + Math.random().toString(36).slice(2,6), from, to }],
        updatedAt: nowIso(),
      } : f)
    })),
    removeFlowEdge: (flowId, edgeId) => set(s => ({
      flows: s.flows.map(f => f.id === flowId ? { ...f, edges: f.edges.filter(e => e.id !== edgeId), updatedAt: nowIso() } : f)
    })),
  }),
  { name: 'orbit-data', version: 2 }
))

/* ============================================================
   Helpers
   ============================================================ */
function useBootstrap() {
  const hydrate = useData(s => s.hydrate)
  const q = useQuery({ queryKey: ['bootstrap'], queryFn: async () => boot })
  useEffect(() => { if (q.data) hydrate(q.data) }, [q.data, hydrate])
  return q
}
const applyTheme = (theme: 'light' | 'dark' | 'system') => {
  const root = document.documentElement
  const mode = theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme
  root.classList.remove('light', 'dark'); root.classList.add(mode); root.style.colorScheme = mode
}
const taskMatches = (t: Task, f: FilterState) => {
  if (t.archived) return false
  if (f.search) {
    const q = f.search.toLowerCase()
    if (!t.title.toLowerCase().includes(q) && !(t.description || '').toLowerCase().includes(q)) return false
  }
  if (f.projectIds.length && !f.projectIds.includes(t.projectId || '')) return false
  if (f.statuses.length && !f.statuses.includes(t.status)) return false
  if (f.priorities.length && !f.priorities.includes(t.priority)) return false
  if (f.tags.length && !f.tags.some(x => t.tags.includes(x))) return false
  if (f.favoriteOnly && !t.favorite) return false
  return true
}
const sortTasks = (items: Task[]) => [...items].sort((a, b) => {
  if (a.status === 'done' && b.status !== 'done') return 1
  if (a.status !== 'done' && b.status === 'done') return -1
  const pr = priorityMeta[b.priority].rank - priorityMeta[a.priority].rank
  if (pr) return pr
  if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate)
  return a.order - b.order
})
const overdue = (t: Task) => !!t.dueDate && t.status !== 'done' && t.status !== 'cancelled' && isPast(parseISO(t.dueDate)) && !isToday(parseISO(t.dueDate))
const subTasks = (tasks: Task[], id: string) => tasks.filter(t => t.parentId === id)

const statusBadge = (s: Status) =>
  <span className={cn('badge', statusMeta[s].color, 'bg-black/5 dark:bg-white/5')}>
    <span className={cn('h-1.5 w-1.5 rounded-full', statusMeta[s].dot)} />
    {statusMeta[s].label}
  </span>

const priorityBadge = (p: Priority) =>
  <span className={cn('badge', priorityMeta[p].color, 'bg-black/5 dark:bg-white/5')}>
    {priorityMeta[p].label}
  </span>

function IconProject({ name, color, className }: { name: string; color: string; className?: string }) {
  const I = iconMap[name] || FolderKanban
  return <div className={cn('h-8 w-8 rounded-xl flex items-center justify-center project-icon transition-transform', className)} style={{ background: color + '22' }}>
    <I className='h-4 w-4' style={{ color }} />
  </div>
}

/* ============================================================
   Context Menu (shared popup — same style as setting popup #5995)
   ============================================================ */
type CtxItem =
  | { kind: 'item'; label: string; icon?: React.ReactNode; danger?: boolean; onClick: () => void; disabled?: boolean }
  | { kind: 'separator' }
  | { kind: 'submenu'; label: string; icon?: React.ReactNode; items: CtxItem[] }

function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: CtxItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  const [openSub, setOpenSub] = useState<number | null>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  useEffect(() => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    let nx = x, ny = y
    if (x + r.width > window.innerWidth) nx = window.innerWidth - r.width - 8
    if (y + r.height > window.innerHeight) ny = window.innerHeight - r.height - 8
    if (nx < 4) nx = 4
    if (ny < 4) ny = 4
    setPos({ x: nx, y: ny })
  }, [x, y])

  return createPortal(
    <div ref={ref}
         style={{ position: 'fixed', top: pos.y, left: pos.x, zIndex: 1000 }}
         className='min-w-[220px] rounded-xl border bg-[hsl(var(--card))] text-[hsl(var(--card-foreground))] shadow-lg p-1 text-sm border-[hsl(var(--border))]'>
      {items.map((it, i) => {
        if (it.kind === 'separator') return <div key={i} className='my-1 h-px bg-[hsl(var(--border))]' />
        if (it.kind === 'submenu') {
          const isOpen = openSub === i
          return <div key={i} className='relative'
            onMouseEnter={() => setOpenSub(i)}
            onMouseLeave={() => setOpenSub(s => s === i ? null : s)}>
            <button className='w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--accent))]'>
              {it.icon}<span className='flex-1 text-left'>{it.label}</span>
              <ChevronRight className='h-3.5 w-3.5 opacity-60' />
            </button>
            {isOpen && (
              <div className='absolute left-full top-0 ml-1 min-w-[220px] max-h-[60vh] overflow-auto rounded-xl border bg-[hsl(var(--card))] shadow-lg p-1 border-[hsl(var(--border))]'>
                {it.items.map((sub, j) => sub.kind === 'separator'
                  ? <div key={j} className='my-1 h-px bg-[hsl(var(--border))]' />
                  : sub.kind === 'item'
                    ? <button key={j} disabled={sub.disabled}
                        onClick={(e) => { e.stopPropagation(); sub.onClick(); onClose() }}
                        className={cn('w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--accent))] text-left disabled:opacity-50', sub.danger && 'text-rose-600')}>
                        {sub.icon}<span className='flex-1 truncate'>{sub.label}</span>
                      </button>
                    : null
                )}
              </div>
            )}
          </div>
        }
        return <button key={i} disabled={it.disabled}
          onClick={(e) => { e.stopPropagation(); it.onClick(); onClose() }}
          className={cn('w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--accent))] text-left disabled:opacity-50', it.danger && 'text-rose-600')}>
          {it.icon}<span className='flex-1 truncate'>{it.label}</span>
        </button>
      })}
    </div>,
    document.body
  )
}

/* Delete confirmation by typing the exact name */
function DeleteConfirm({ title, name, onClose, onConfirm }: { title: string; name: string; onClose: () => void; onConfirm: () => void }) {
  const [v, setV] = useState('')
  return createPortal(
    <>
      <div className='popup-overlay' onClick={onClose} />
      <div className='popup-shell panel p-0' style={{ maxWidth: 420 }}>
        <div className='p-4 border-b'>
          <div className='text-sm font-semibold'>{title}</div>
          <div className='mt-1 text-xs text-zinc-500'>This action cannot be undone. Type <span className='font-semibold text-[hsl(var(--foreground))]'>{name}</span> to confirm.</div>
        </div>
        <div className='p-4'>
          <input autoFocus className='input' placeholder={name} value={v} onChange={e => setV(e.target.value)} />
        </div>
        <div className='flex items-center justify-end gap-2 px-4 py-3 border-t bg-zinc-50 dark:bg-zinc-900'>
          <button className='btn btn-secondary' onClick={onClose}>Cancel</button>
          <button className='btn btn-primary disabled:opacity-50' style={{ background: '#dc2626' }} disabled={v.trim() !== name.trim()} onClick={() => { onConfirm(); onClose() }}>
            <Trash2 className='h-4 w-4' /> Delete
          </button>
        </div>
      </div>
    </>,
    document.body
  )
}

/* Hook + helpers to wire a left-click context menu on tasks / projects */
function useContextMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: CtxItem[] } | null>(null)
  const close = () => setMenu(null)
  const node = menu ? <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={close} /> : null
  return { open: (e: React.MouseEvent, items: CtxItem[]) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, items }) }, close, node }
}

function buildTaskMenu(
  task: Task,
  ctx: {
    projects: Project[]; flows: Flow[]; navigate: (url: string) => void;
    onRename: () => void; onCopyLink: () => void; onOpenNewTab: () => void;
    onDelete: () => void;
  }
): CtxItem[] {
  const d = useData.getState()
  const usedFlows = ctx.flows.filter(f => f.nodes.some(n => n.taskId === task.id))
  return [
    { kind: 'item', label: 'Rename', icon: <Pencil className='h-3.5 w-3.5' />, onClick: ctx.onRename },
    { kind: 'item', label: 'Duplicate', icon: <Copy className='h-3.5 w-3.5' />, onClick: () => d.duplicateTask(task.id) },
    { kind: 'item', label: 'Copy link', icon: <LinkIcon className='h-3.5 w-3.5' />, onClick: ctx.onCopyLink },
    { kind: 'item', label: 'Open in new tab', icon: <ExternalLink className='h-3.5 w-3.5' />, onClick: ctx.onOpenNewTab },
    { kind: 'item', label: task.favorite ? 'Remove from favorites' : 'Add to favorites', icon: <Star className='h-3.5 w-3.5' />, onClick: () => d.toggleFav(task.id) },
    { kind: 'item', label: task.archived ? 'Unarchive' : 'Archive task', icon: <Archive className='h-3.5 w-3.5' />, onClick: () => d.archiveTask(task.id) },
    { kind: 'separator' },
    { kind: 'submenu', label: 'Move to project', icon: <FolderInput className='h-3.5 w-3.5' />, items: [
      { kind: 'item', label: 'No project', onClick: () => d.moveTaskToProject(task.id, undefined) },
      ...ctx.projects.map<CtxItem>(p => ({ kind: 'item', label: p.name, icon: <span className='h-2 w-2 rounded-full inline-block' style={{ background: p.color }} />, onClick: () => d.moveTaskToProject(task.id, p.id) }))
    ] },
    ...(usedFlows.length > 0
      ? [
          { kind: 'submenu' as const, label: 'Go to flow canvas', icon: <GitBranch className='h-3.5 w-3.5' />, items: usedFlows.map<CtxItem>(f => ({
            kind: 'item', label: f.name, icon: <Workflow className='h-3.5 w-3.5' />, onClick: () => ctx.navigate(`/taskflow/${f.id}`)
          })) }
        ]
      : []),
    { kind: 'separator' },
    { kind: 'item', label: 'Delete task…', icon: <Trash2 className='h-3.5 w-3.5' />, danger: true, onClick: ctx.onDelete },
  ]
}

function buildProjectMenu(
  project: Project,
  ctx: {
    onRename: () => void; onEditIcon: () => void; onCopyLink: () => void; onOpenNewTab: () => void; onDelete: () => void;
  }
): CtxItem[] {
  const d = useData.getState()
  return [
    { kind: 'item', label: 'Rename', icon: <Pencil className='h-3.5 w-3.5' />, onClick: ctx.onRename },
    { kind: 'item', label: 'Edit project icon', icon: <Sparkles className='h-3.5 w-3.5' />, onClick: ctx.onEditIcon },
    { kind: 'item', label: 'Duplicate', icon: <Copy className='h-3.5 w-3.5' />, onClick: () => d.duplicateProject(project.id) },
    { kind: 'item', label: 'Copy link', icon: <LinkIcon className='h-3.5 w-3.5' />, onClick: ctx.onCopyLink },
    { kind: 'item', label: 'Open in new tab', icon: <ExternalLink className='h-3.5 w-3.5' />, onClick: ctx.onOpenNewTab },
    { kind: 'item', label: project.favorite ? 'Remove from favorites' : 'Add to favorites', icon: <Star className='h-3.5 w-3.5' />, onClick: () => d.toggleProjectFav(project.id) },
    { kind: 'item', label: 'Archive project', icon: <Archive className='h-3.5 w-3.5' />, onClick: () => d.archiveProject(project.id) },
    { kind: 'separator' },
    { kind: 'item', label: 'Delete project…', icon: <Trash2 className='h-3.5 w-3.5' />, danger: true, onClick: ctx.onDelete },
  ]
}

/* Edit-name modal (used by Rename actions) */
function NamePrompt({ title, initial, label = 'Name', onClose, onSave }: { title: string; initial: string; label?: string; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(initial)
  return createPortal(
    <>
      <div className='popup-overlay' onClick={onClose} />
      <div className='popup-shell panel p-0' style={{ maxWidth: 460 }}>
        <div className='p-4 border-b text-sm font-semibold'>{title}</div>
        <div className='p-4 space-y-2'>
          <div className='text-[11px] uppercase tracking-wider text-zinc-500'>{label}</div>
          <input autoFocus className='input' value={v} onChange={e => setV(e.target.value)} />
        </div>
        <div className='flex items-center justify-end gap-2 px-4 py-3 border-t bg-zinc-50 dark:bg-zinc-900'>
          <button className='btn btn-secondary' onClick={onClose}>Cancel</button>
          <button className='btn btn-primary' disabled={!v.trim()} onClick={() => { onSave(v.trim()); onClose() }}>Save</button>
        </div>
      </div>
    </>,
    document.body
  )
}

/* Icon picker for projects */
function IconPicker({ project, onClose }: { project: Project; onClose: () => void }) {
  const updateProject = useData(s => s.updateProject)
  const iconNames = Object.keys(iconMap)
  return createPortal(
    <>
      <div className='popup-overlay' onClick={onClose} />
      <div className='popup-shell panel p-0' style={{ maxWidth: 460 }}>
        <div className='p-4 border-b text-sm font-semibold'>Edit project icon</div>
        <div className='p-4 space-y-3'>
          <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Icon</div>
          <div className='flex flex-wrap gap-2'>
            {iconNames.map(n => {
              const I = iconMap[n]
              return <button key={n} onClick={() => updateProject(project.id, { icon: n })}
                className={cn('h-10 w-10 rounded-xl flex items-center justify-center border transition', project.icon === n ? 'ring-2 ring-indigo-500/40' : 'hover:bg-[hsl(var(--accent))]')}
                style={{ background: project.color + '22' }}>
                <I className='h-4 w-4' style={{ color: project.color }} />
              </button>
            })}
          </div>
          <div className='text-[11px] uppercase tracking-wider text-zinc-500 mt-3'>Color</div>
          <div className='flex flex-wrap gap-2'>
            {colors.map(c => (
              <button key={c} onClick={() => updateProject(project.id, { color: c })}
                className={cn('h-7 w-7 rounded-full border transition', project.color === c ? 'ring-2 ring-offset-2 ring-indigo-500/50' : '')}
                style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className='flex items-center justify-end gap-2 px-4 py-3 border-t bg-zinc-50 dark:bg-zinc-900'>
          <button className='btn btn-primary' onClick={onClose}>Done</button>
        </div>
      </div>
    </>,
    document.body
  )
}

/* Inline TaskFlow badge on a task — visible everywhere a task is rendered */
function TaskFlowBadge({ taskId, compact = false }: { taskId: string; compact?: boolean }) {
  const flows = useData(s => s.flows)
  const navigate = useNavigate()
  const ctx = useContextMenu()
  const used = flows.filter(f => f.nodes.some(n => n.taskId === taskId))
  if (used.length === 0) return null
  const title = used.map(f => f.name).join(', ')
  return <>
    <button
      title={`In flow: ${title}`}
      onClick={(e) => {
        e.stopPropagation()
        if (used.length === 1) navigate(`/taskflow/${used[0].id}`)
        else ctx.open(e, used.map(f => ({ kind: 'item' as const, label: f.name, icon: <Workflow className='h-3.5 w-3.5' />, onClick: () => navigate(`/taskflow/${f.id}`) })))
      }}
      className={cn('inline-flex items-center gap-1 rounded-md text-indigo-600 hover:bg-indigo-500/10 transition', compact ? 'h-5 w-5 justify-center' : 'px-1.5 py-0.5 text-[10px] font-medium')}
    >
      <Workflow className='h-3 w-3' />
      {!compact && <span>{used.length}</span>}
    </button>
    {ctx.node}
  </>
}

/* ============================================================
   Empty States (Improvement #3)
   ============================================================ */
function Empty({ title, desc, icon: Icon = Inbox, action }: { title: string; desc: string; icon?: React.ComponentType<{ className?: string }>; action?: React.ReactNode }) {
  return (
    <div className='empty-state'>
      <div className='empty-illustration'><Icon /></div>
      <div className='text-sm font-semibold text-[hsl(var(--foreground))]'>{title}</div>
      <div className='mt-1 text-xs text-zinc-500 max-w-sm'>{desc}</div>
      {action && <div className='mt-4'>{action}</div>}
    </div>
  )
}

function KanbanEmpty({ onCreate }: { onCreate?: () => void }) {
  return (
    <div className='empty-state'>
      <div className='empty-illustration'>
        <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinecap='round' strokeLinejoin='round'>
          <rect x='3' y='4' width='6' height='16' rx='2' />
          <rect x='10' y='4' width='6' height='10' rx='2' />
          <rect x='17' y='4' width='4' height='6' rx='1.5' />
        </svg>
      </div>
      <div className='text-sm font-semibold'>Your board is wide open</div>
      <div className='mt-1 text-xs text-zinc-500 max-w-sm'>Drag a task here, or create one to get started.</div>
      <div className='mt-4 flex flex-wrap items-center justify-center gap-2'>
        {onCreate && <button className='btn btn-primary' onClick={onCreate}><Plus className='h-4 w-4' /> Create task</button>}
        <span className='text-[11px] text-zinc-500 inline-flex items-center gap-1'>
          <span className='inline-block h-2 w-2 rounded-full border border-dashed border-zinc-400' /> Drag task here
        </span>
      </div>
    </div>
  )
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={cn('panel p-4', className)}>{children}</motion.div>
}

function StatusDot({ status, onClick }: { status: Status; onClick?: () => void }) {
  const I = statusMeta[status].icon
  return <button onClick={onClick} className='mt-0.5'><I className={cn('h-4 w-4', statusMeta[status].color)} /></button>
}

/* ============================================================
   Task Row (Improvement #2: selected row + #4: badge spacing)
   ============================================================ */
function TaskRow({ task, showProject = true }: { task: Task; showProject?: boolean }) {
  const toggleDone = useData(s => s.toggleDone)
  const toggleFav = useData(s => s.toggleFav)
  const setUI = useUI(s => s.set)
  const selected = useUI(s => s.selected)
  const projects = useData(s => s.projects)
  const tags = useData(s => s.tags)
  const flows = useData(s => s.flows)
  const deleteTask = useData(s => s.deleteTask)
  const updateTask = useData(s => s.updateTask)
  const navigate = useNavigate()
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: task.id })
  const style = { transform: CSS.Transform.toString(transform), transition }
  const p = projects.find(x => x.id === task.projectId)
  const ts = tags.filter(t => task.tags.includes(t.id))
  const isSelected = selected === task.id
  const ctx = useContextMenu()
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const openMenu = (e: React.MouseEvent) => {
    ctx.open(e, buildTaskMenu(task, {
      projects, flows, navigate,
      onRename: () => setRenaming(true),
      onCopyLink: () => { try { navigator.clipboard?.writeText(window.location.origin + '/?task=' + task.id) } catch {} },
      onOpenNewTab: () => window.open(window.location.origin + '/?task=' + task.id, '_blank'),
      onDelete: () => setConfirming(true),
    }))
  }

  return (
    <motion.div
      ref={setNodeRef}
      style={style}
      layout
      className={cn('group panel p-3 cursor-pointer task-row', isSelected && 'is-selected')}
      onClick={() => setUI({ selected: task.id, details: true })}
      onContextMenu={openMenu}
    >
      {ctx.node}
      {renaming && <NamePrompt title='Rename task' initial={task.title} label='Title' onClose={() => setRenaming(false)} onSave={(v) => updateTask(task.id, { title: v })} />}
      {confirming && <DeleteConfirm title='Delete task' name={task.title} onClose={() => setConfirming(false)} onConfirm={() => deleteTask(task.id)} />}
      <div className='flex gap-3 items-start'>
        <button {...attributes} {...listeners} onClick={e => e.stopPropagation()} className='opacity-0 group-hover:opacity-100 mt-1'>
          <GripVertical className='h-3.5 w-3.5 text-zinc-400' />
        </button>
        <StatusDot status={task.status} onClick={() => toggleDone(task.id)} />
        <div className='min-w-0 flex-1'>
          <div className='flex items-start gap-2'>
            <div className={cn('text-sm font-medium flex-1', task.status === 'done' && 'line-through text-zinc-400')}>{task.title}</div>
            <TaskFlowBadge taskId={task.id} compact />
            <button onClick={e => { e.stopPropagation(); toggleFav(task.id) }}>
              <Star className={cn('h-4 w-4', task.favorite ? 'fill-amber-400 text-amber-400' : 'text-zinc-400')} />
            </button>
            <button onClick={(e) => { e.stopPropagation(); openMenu(e) }} className='opacity-0 group-hover:opacity-100 transition'>
              <MoreHorizontal className='h-4 w-4 text-zinc-400' />
            </button>
          </div>
          {task.description && <div className='mt-0.5 text-xs text-zinc-500 line-clamp-1'>{task.description}</div>}
          {/* badge row — extra gap for breathing room (Improvement #4) */}
          <div className='mt-2 flex flex-wrap gap-x-3 gap-y-2 text-[11px] text-zinc-500'>
            {task.dueDate && (
              <span className={cn('inline-flex items-center gap-1.5', overdue(task) && 'text-rose-600')}>
                <CalendarDays className='h-3 w-3' />
                {format(parseISO(task.dueDate), 'MMM d')}{task.time && ` · ${task.time}`}
              </span>
            )}
            {task.estimatedMinutes && (
              <span className='inline-flex items-center gap-1.5'>
                <Clock3 className='h-3 w-3' />
                {task.estimatedMinutes}m
              </span>
            )}
            {showProject && p && (
              <span className='inline-flex items-center gap-1.5'>
                <span className='h-2 w-2 rounded-full' style={{ background: p.color }} />
                {p.name}
              </span>
            )}
            {priorityBadge(task.priority)}
            {ts.slice(0, 2).map(t => (
              <span key={t.id} className='badge bg-black/5 dark:bg-white/5'>
                <span className='h-1.5 w-1.5 rounded-full' style={{ background: t.color }} />
                {t.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function TaskList({ tasks, showProject = true, empty = 'No tasks', emptyDesc, emptyAction }: { tasks: Task[]; showProject?: boolean; empty?: string; emptyDesc?: string; emptyAction?: React.ReactNode }) {
  const reorder = useData(s => s.reorder)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const setUI = useUI(s => s.set)
  if (!tasks.length) {
    return <Empty
      title={empty}
      desc={emptyDesc || 'You are all caught up.'}
      action={emptyAction || <button className='btn btn-primary' onClick={() => setUI({ quick: true })}><Plus className='h-4 w-4' /> Create task</button>}
    />
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e: DragEndEvent) => {
      if (!e.over || e.active.id === e.over.id) return
      const ids = tasks.map(t => t.id)
      reorder(arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))))
    }}>
      <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
        <div className='space-y-2'>
          {tasks.map(t => <TaskRow key={t.id} task={t} showProject={showProject} />)}
        </div>
      </SortableContext>
    </DndContext>
  )
}

/* ============================================================
   Sidebar (Improvement #1: projects + sidebar search fit)
   ============================================================ */
function Sidebar() {
  const ui = useUI()
  const data = useData()
  const counts = {
    today: data.tasks.filter(t => t.dueDate === todayStr && t.status !== 'done').length,
    upcoming: data.tasks.filter(t => t.dueDate && t.dueDate > todayStr && t.status !== 'done').length,
    favorites: data.tasks.filter(t => t.favorite).length,
    completed: data.tasks.filter(t => t.status === 'done').length,
  }
  const roots = [...data.projects].sort((a, b) => a.order - b.order)
  const projectIds = roots.map(p => p.id)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  return (
    <div className='h-full flex flex-col'>
      <div className='h-14 border-b px-4 flex items-center gap-3'>
        <div className='h-8 w-8 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-bold'>O</div>
        {ui.sidebar && <div><div className='text-sm font-semibold'>Orbit</div><div className='text-[10px] text-zinc-500'>Tasks & Calendar</div></div>}
      </div>

      {ui.sidebar && (
        <button className='sidebar-search' onClick={() => ui.set({ command: true })}>
          <Search className='h-4 w-4 shrink-0' />
          <span className='sidebar-search-label'>Search…</span>
          <span className='sidebar-search-kbd'>⌘K</span>
        </button>
      )}

      {/* Premium quick-link to All tasks — always visible in the sidebar */}
      {ui.sidebar && (
        <NavLink
          to='/all-tasks'
          className='all-tasks-link'
          onClick={() => ui.set({ mobileNav: false })}
        >
          <span className='inline-flex items-center gap-2 min-w-0'>
            <ListChecks className='h-4 w-4 shrink-0' />
            <span className='truncate font-medium'>Show every task</span>
          </span>
          <span className='all-tasks-count'>{data.tasks.filter(t => !t.archived).length}</span>
        </NavLink>
      )}

      <div className='mt-3 flex-1 overflow-y-auto scrollbar-thin px-2 space-y-1'>
        {navItems.map(i => (
          <NavLink
            key={i.to}
            to={i.to}
            end={i.to === '/dashboard'}
            className={({ isActive }) => cn('nav-item', isActive && 'is-active')}
            onClick={() => ui.set({ mobileNav: false })}
          >
            <i.icon className='h-4 w-4 text-zinc-500' />
            {ui.sidebar && <>
              <span className='flex-1 truncate'>{i.label}</span>
              {i.to === '/today' && counts.today > 0 && <span className='text-[10px] text-zinc-500'>{counts.today}</span>}
              {i.to === '/upcoming' && counts.upcoming > 0 && <span className='text-[10px] text-zinc-500'>{counts.upcoming}</span>}
              {i.to === '/favorites' && counts.favorites > 0 && <span className='text-[10px] text-zinc-500'>{counts.favorites}</span>}
              {i.to === '/completed' && counts.completed > 0 && <span className='text-[10px] text-zinc-500'>{counts.completed}</span>}
            </>}
          </NavLink>
        ))}

        {ui.sidebar && (
          <>
            <div className='mt-5 mb-2 px-3 text-[11px] uppercase tracking-wider text-zinc-500 flex items-center justify-between'>
              <span className='font-semibold text-zinc-600 dark:text-zinc-400'>Projects</span>
              <button onClick={() => { const n = prompt('Project name'); if (n) data.addProject(n) }}>
                <Plus className='h-3 w-3' />
              </button>
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => {
              if (!e.over || e.active.id === e.over.id) return
              data.reorderProjects(arrayMove(projectIds, projectIds.indexOf(String(e.active.id)), projectIds.indexOf(String(e.over.id))))
            }}>
              <SortableContext items={projectIds} strategy={verticalListSortingStrategy}>
                <div className='space-y-1'>
                  {roots.map(p => <ProjectItem key={p.id} project={p} />)}
                </div>
              </SortableContext>
            </DndContext>
          </>
        )}
      </div>
    </div>
  )
}

function ProjectItem({ project }: { project: Project }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: project.id })
  const style = { transform: CSS.Transform.toString(transform), transition, ['--project-color' as any]: project.color }
  const count = useData(s => s.tasks).filter(t => t.projectId === project.id && t.status !== 'done' && !t.archived).length
  const updateProject = useData(s => s.updateProject)
  const deleteProject = useData(s => s.deleteProject)
  const ctx = useContextMenu()
  const [renaming, setRenaming] = useState(false)
  const [editingIcon, setEditingIcon] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const openMenu = (e: React.MouseEvent) => {
    ctx.open(e, buildProjectMenu(project, {
      onRename: () => setRenaming(true),
      onEditIcon: () => setEditingIcon(true),
      onCopyLink: () => { try { navigator.clipboard?.writeText(window.location.origin + '/projects/' + project.id) } catch {} },
      onOpenNewTab: () => window.open(window.location.origin + '/projects/' + project.id, '_blank'),
      onDelete: () => setConfirming(true),
    }))
  }

  return (
    <>
      {ctx.node}
      {renaming && <NamePrompt title='Rename project' initial={project.name} label='Name' onClose={() => setRenaming(false)} onSave={(v) => updateProject(project.id, { name: v })} />}
      {editingIcon && <IconPicker project={project} onClose={() => setEditingIcon(false)} />}
      {confirming && <DeleteConfirm title='Delete project' name={project.name} onClose={() => setConfirming(false)} onConfirm={() => deleteProject(project.id)} />}
      <NavLink
        ref={setNodeRef as any}
        style={style as React.CSSProperties}
        to={`/projects/${project.id}`}
        className={({ isActive }) => cn('project-item', isActive && 'is-active')}
        onContextMenu={openMenu}
      >
        <button {...attributes} {...listeners} className='opacity-40 hover:opacity-100 transition' onClick={e => e.stopPropagation()}>
          <GripVertical className='h-3 w-3 text-zinc-400' />
        </button>
        <span className='project-dot' style={{ background: project.color }} />
        <IconProject name={project.icon} color={project.color} className='!h-7 !w-7' />
        <span className='flex-1 truncate font-medium'>{project.name}</span>
        {project.favorite && <Star className='h-3 w-3 fill-amber-400 text-amber-400' />}
        {count > 0 && <span className='text-[10px] text-zinc-500 tabular-nums'>{count}</span>}
        <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); openMenu(e) }} className='opacity-0 hover:opacity-100 group-hover:opacity-100 transition'>
          <MoreHorizontal className='h-3.5 w-3.5 text-zinc-400' />
        </button>
      </NavLink>
    </>
  )
}

/* ============================================================
   Topbar (Improvement #5)
   ============================================================ */
function Topbar() {
  const ui = useUI()
  const navigate = useNavigate()
  const theme = ui.theme
  useEffect(() => applyTheme(theme), [theme])

  return (
    <div className='topbar'>
      <button className='btn btn-ghost md:hidden' onClick={() => ui.set({ mobileNav: true })}>
        <Menu className='h-4 w-4' />
      </button>
      <button className='btn btn-ghost hidden md:inline-flex' onClick={() => ui.set({ sidebar: !ui.sidebar })}>
        <PanelLeft className='h-4 w-4' />
      </button>
      <button className='btn btn-ghost' onClick={() => ui.set({ filters: true })}>
        <Filter className='h-4 w-4' />
      </button>
      <button className='btn btn-ghost' onClick={() => ui.set({ command: true })}>
        <Search className='h-4 w-4' />
      </button>
      <div className='ml-auto flex items-center gap-2'>
        <button className='btn btn-ghost' onClick={() => ui.set({ theme: theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light' })}>
          {theme === 'light' ? <Sun className='h-4 w-4' /> : theme === 'dark' ? <Moon className='h-4 w-4' /> : <Monitor className='h-4 w-4' />}
        </button>
        <button className='btn btn-primary' onClick={() => ui.set({ quick: true })}>
          <Plus className='h-4 w-4' />
          <span className='hidden sm:inline'>New task</span>
        </button>
      </div>
    </div>
  )
}

/* ============================================================
   Pages
   ============================================================ */
function Dashboard() {
  const tasks = useData(s => s.tasks).filter(t => !t.archived)
  const projects = useData(s => s.projects)
  const setUI = useUI(s => s.set)
  const todays = sortTasks(tasks.filter(t => t.dueDate === todayStr))
  const due = sortTasks(tasks.filter(overdue))
  const upcoming = sortTasks(tasks.filter(t => t.dueDate && t.dueDate > todayStr)).slice(0, 5)
  const completed = tasks.filter(t => t.status === 'done').slice(0, 5)
  const week = eachDayOfInterval({ start: startOfWeek(new Date(), { weekStartsOn: 1 }), end: endOfWeek(new Date(), { weekStartsOn: 1 }) })
    .map(day => ({ day, done: tasks.filter(t => t.completedAt && isWithinInterval(parseISO(t.completedAt), { start: day, end: addDays(day, 1) })).length }))
  const max = Math.max(1, ...week.map(x => x.done))
  const statCards = [
    { label: 'Today', value: todays.length, icon: Sun },
    { label: 'Overdue', value: due.length, icon: AlertCircle },
    { label: 'Completed', value: completed.length, icon: CheckCircle2 },
    { label: 'Projects', value: projects.length, icon: FolderKanban },
  ]

  return (
    <div className='p-6 space-y-6 overflow-y-auto scrollbar-thin h-full'>
      <div className='grid grid-cols-2 xl:grid-cols-4 gap-3'>
        {statCards.map(({ label, value, icon: Icon }, i) => (
          <Card key={i}>
            <div className='flex items-center gap-2 text-zinc-500 text-xs uppercase tracking-wider'><Icon className='h-4 w-4' />{label}</div>
            <div className='mt-2 text-2xl font-semibold'>{value}</div>
          </Card>
        ))}
      </div>
      <div className='grid lg:grid-cols-3 gap-6'>
        <Card className='lg:col-span-2'>
          <div className='mb-3 flex items-center justify-between'>
            <div className='text-xs uppercase tracking-wider text-zinc-500'>Today</div>
          </div>
          {due.length > 0 && <div className='mb-3'>
            <div className='mb-2 text-[11px] uppercase tracking-wider text-rose-600'>Overdue</div>
            <TaskList tasks={due.slice(0, 3)} />
          </div>}
          <TaskList tasks={todays.slice(0, 6)} empty='Nothing for today' emptyDesc='Enjoy a quieter day or plan ahead.' />
        </Card>
        <Card>
          <div className='text-xs uppercase tracking-wider text-zinc-500 mb-4'>Weekly progress</div>
          <div className='flex items-end gap-2 h-32'>
            {week.map((x, i) => (
              <div key={i} className='flex-1 flex flex-col items-center gap-2'>
                <motion.div initial={{ height: 0 }} animate={{ height: `${(x.done / max) * 100}%` }} className='w-full rounded-t-xl bg-indigo-500/70' style={{ minHeight: 2 }} />
                <div className='text-[10px] text-zinc-500'>{format(x.day, 'EEEEE')}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <div className='text-xs uppercase tracking-wider text-zinc-500 mb-3'>Upcoming</div>
          <TaskList tasks={upcoming} empty='Nothing scheduled' emptyDesc='Your week is clear.' />
        </Card>
        <Card>
          <div className='text-xs uppercase tracking-wider text-zinc-500 mb-3'>Project progress</div>
          <div className='space-y-3'>
            {projects.map(p => {
              const items = tasks.filter(t => t.projectId === p.id && !t.archived)
              const done = items.filter(t => t.status === 'done').length
              const pct = items.length ? Math.round(done / items.length * 100) : 0
              return (
                <NavLink key={p.id} to={`/projects/${p.id}`} className='block'>
                  <div className='flex items-center gap-2 mb-1'>
                    <span className='h-2 w-2 rounded-full' style={{ background: p.color }} />
                    <span className='text-sm flex-1 truncate'>{p.name}</span>
                    <span className='text-[10px] text-zinc-500'>{pct}%</span>
                  </div>
                  <div className='h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden'>
                    <div className='h-full' style={{ width: `${pct}%`, background: p.color }} />
                  </div>
                </NavLink>
              )
            })}
          </div>
        </Card>
        <Card>
          <div className='text-xs uppercase tracking-wider text-zinc-500 mb-3'>Recently completed</div>
          <div className='space-y-2'>
            {completed.length === 0 && <div className='text-xs text-zinc-500'>Nothing completed yet.</div>}
            {completed.map(t => (
              <div key={t.id} className='flex items-center gap-2 text-sm'>
                <CheckCircle2 className='h-4 w-4 text-emerald-500' />
                <span className='line-through text-zinc-500'>{t.title}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

function TodayPage() {
  const f = useData(s => s.filters)
  const tasks = sortTasks(useData(s => s.tasks).filter(t => taskMatches(t, f) && t.dueDate === todayStr))
  const due = tasks.filter(overdue)
  return (
    <div className='p-6 space-y-6 overflow-y-auto h-full'>
      {due.length > 0 && (
        <div>
          <div className='mb-2 text-[11px] uppercase tracking-wider text-rose-600'>Overdue</div>
          <TaskList tasks={due} />
        </div>
      )}
      <div>
        <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Today</div>
        <TaskList tasks={tasks} empty='Nothing on your plate today' emptyDesc='Take a breather or plan ahead.' />
      </div>
    </div>
  )
}
function UpcomingPage() {
  const f = useData(s => s.filters)
  const tasks = sortTasks(useData(s => s.tasks).filter(t => taskMatches(t, f) && t.dueDate && t.dueDate >= todayStr))
  return <div className='p-6 overflow-y-auto h-full'><TaskList tasks={tasks} empty='Nothing upcoming' emptyDesc='No future tasks scheduled yet.' /></div>
}
function FavoritesPage() {
  const tasks = sortTasks(useData(s => s.tasks).filter(t => t.favorite && !t.archived))
  return <div className='p-6 overflow-y-auto h-full'><TaskList tasks={tasks} empty='No favorites yet' emptyDesc='Star tasks to find them faster.' /></div>
}
function CompletedPage() {
  const tasks = sortTasks(useData(s => s.tasks).filter(t => t.status === 'done' && !t.archived))
  return <div className='p-6 overflow-y-auto h-full'><TaskList tasks={tasks} empty='Nothing completed yet' emptyDesc='Finished work will appear here.' /></div>
}
function ArchivePage() {
  const tasks = sortTasks(useData(s => s.tasks).filter(t => t.archived))
  return <div className='p-6 overflow-y-auto h-full'><TaskList tasks={tasks} empty='Archive is empty' emptyDesc='Archived tasks land here.' /></div>
}

/* ============================================================
   All Tasks — every task ever created, except archived (filterable).
   ============================================================ */
function AllTasksPage() {
  const allTasks = useData(s => s.tasks)
  const projects = useData(s => s.projects)
  const tags = useData(s => s.tags)
  const setUI = useUI(s => s.set)

  type SortKey = 'created' | 'updated' | 'due' | 'priority' | 'title'
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [priority, setPriority] = useState<Priority | 'all'>('all')
  const [projectId, setProjectId] = useState<string>('all')
  const [tagId, setTagId] = useState<string>('all')
  const [favOnly, setFavOnly] = useState(false)
  const [includeDone, setIncludeDone] = useState(true)
  const [includeArchived, setIncludeArchived] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('updated')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  const filtered = useMemo(() => {
    let list = allTasks.slice()
    if (!includeArchived) list = list.filter(t => !t.archived)
    if (!includeDone) list = list.filter(t => t.status !== 'done')
    if (status !== 'all') list = list.filter(t => t.status === status)
    if (priority !== 'all') list = list.filter(t => t.priority === priority)
    if (projectId !== 'all') list = list.filter(t => (t.projectId || '') === (projectId === 'none' ? '' : projectId))
    if (tagId !== 'all') list = list.filter(t => t.tags.includes(tagId))
    if (favOnly) list = list.filter(t => t.favorite)
    if (query.trim()) {
      const q = query.trim().toLowerCase()
      list = list.filter(t =>
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
      )
    }
    const dir = sortDir === 'asc' ? 1 : -1
    list.sort((a, b) => {
      let r = 0
      switch (sortKey) {
        case 'title': r = a.title.localeCompare(b.title); break
        case 'priority': r = priorityMeta[a.priority].rank - priorityMeta[b.priority].rank; break
        case 'due': r = (a.dueDate || '\uffff').localeCompare(b.dueDate || '\uffff'); break
        case 'created': r = a.createdAt.localeCompare(b.createdAt); break
        case 'updated':
        default: r = a.updatedAt.localeCompare(b.updatedAt); break
      }
      return r * dir
    })
    return list
  }, [allTasks, includeArchived, includeDone, status, priority, projectId, tagId, favOnly, query, sortKey, sortDir])

  const total = allTasks.filter(t => !t.archived).length
  const archivedCount = allTasks.filter(t => t.archived).length
  const resetFilters = () => {
    setQuery(''); setStatus('all'); setPriority('all'); setProjectId('all'); setTagId('all')
    setFavOnly(false); setIncludeDone(true); setIncludeArchived(false); setSortKey('updated'); setSortDir('desc')
  }

  return (
    <div className='h-full flex flex-col'>
      {/* Header */}
      <div className='border-b px-4 sm:px-6 py-4 flex flex-wrap items-center gap-3'>
        <div>
          <div className='text-lg font-semibold flex items-center gap-2'><ListChecks className='h-5 w-5' /> All tasks</div>
          <div className='text-xs text-zinc-500'>Every task you have ever created · archived hidden by default · fully filterable.</div>
        </div>
        <div className='ml-auto flex items-center gap-2'>
          <div className='text-[11px] uppercase tracking-wider text-zinc-500'>
            Showing <span className='font-semibold text-[hsl(var(--foreground))]'>{filtered.length}</span> of {total}{archivedCount > 0 && <> · {archivedCount} archived</>}
          </div>
          <button className='btn btn-primary' onClick={() => setUI({ quick: true })}><Plus className='h-4 w-4' /> New task</button>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className='border-b px-4 sm:px-6 py-3 flex flex-wrap items-center gap-2 text-sm'>
        <div className='relative flex-1 min-w-[200px] max-w-md'>
          <Search className='h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500' />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder='Search title or description…'
            className='input pl-9'
          />
        </div>
        <select className='input !w-auto !h-9' value={status} onChange={e => setStatus(e.target.value as Status | 'all')}>
          <option value='all'>Status: all</option>
          {(Object.keys(statusMeta) as Status[]).map(s => <option key={s} value={s}>{statusMeta[s].label}</option>)}
        </select>
        <select className='input !w-auto !h-9' value={priority} onChange={e => setPriority(e.target.value as Priority | 'all')}>
          <option value='all'>Priority: all</option>
          {(Object.keys(priorityMeta) as Priority[]).map(p => <option key={p} value={p}>{priorityMeta[p].label}</option>)}
        </select>
        <select className='input !w-auto !h-9' value={projectId} onChange={e => setProjectId(e.target.value)}>
          <option value='all'>Project: all</option>
          <option value='none'>No project</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className='input !w-auto !h-9' value={tagId} onChange={e => setTagId(e.target.value)}>
          <option value='all'>Tag: all</option>
          {tags.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <label className='inline-flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--accent))] cursor-pointer'>
          <input type='checkbox' checked={favOnly} onChange={e => setFavOnly(e.target.checked)} /> Favorites
        </label>
        <label className='inline-flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--accent))] cursor-pointer'>
          <input type='checkbox' checked={includeDone} onChange={e => setIncludeDone(e.target.checked)} /> Done
        </label>
        <label className='inline-flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg hover:bg-[hsl(var(--accent))] cursor-pointer'>
          <input type='checkbox' checked={includeArchived} onChange={e => setIncludeArchived(e.target.checked)} /> Archived
        </label>
        <div className='ml-auto flex items-center gap-2'>
          <select className='input !w-auto !h-9' value={sortKey} onChange={e => setSortKey(e.target.value as SortKey)}>
            <option value='updated'>Sort: updated</option>
            <option value='created'>Sort: created</option>
            <option value='due'>Sort: due date</option>
            <option value='priority'>Sort: priority</option>
            <option value='title'>Sort: title</option>
          </select>
          <button
            className='btn btn-secondary !h-9'
            title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
            onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
          >
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>
          <button className='btn btn-ghost !h-9' onClick={resetFilters}>Reset</button>
        </div>
      </div>

      {/* List */}
      <div className='flex-1 min-h-0 overflow-y-auto scrollbar-thin p-4 sm:p-6'>
        <TaskList
          tasks={filtered}
          empty='No tasks match'
          emptyDesc='Try clearing some filters or create a new task.'
          emptyAction={<button className='btn btn-secondary' onClick={resetFilters}>Reset filters</button>}
        />
      </div>
    </div>
  )
}

/* Defensive boundary so a runtime error in a sub-tree (e.g. canvas drag) never
   takes down the whole app. Renders a recovery panel instead of a blank screen. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode; fallback?: React.ReactNode }, { err: Error | null }> {
  constructor(props: any){ super(props); this.state = { err: null } }
  static getDerivedStateFromError(err: Error){ return { err } }
  componentDidCatch(err: Error){ console.error('[Orbit] caught render error:', err) }
  reset = () => this.setState({ err: null })
  render(){
    if (this.state.err){
      return this.props.fallback ?? (
        <div className='h-full flex items-center justify-center p-6'>
          <div className='panel p-6 max-w-md text-center'>
            <div className='text-sm font-semibold mb-2'>Something went wrong</div>
            <div className='text-xs text-zinc-500 mb-4'>The view hit an unexpected error. You can keep working — the rest of the app is fine.</div>
            <div className='flex justify-center gap-2'>
              <button className='btn btn-secondary' onClick={this.reset}>Try again</button>
              <a className='btn btn-primary' href='/today'>Back to Today</a>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function TagsPage() {
  const tags = useData(s => s.tags)
  const tasks = useData(s => s.tasks)
  const addTag = useData(s => s.addTag)
  const updateTag = useData(s => s.updateTag)
  const deleteTag = useData(s => s.deleteTag)
  const [tab, setTab] = useState<'view' | 'manage'>('view')
  const [active, setActive] = useState(tags[0]?.id || '')
  const [confirmDel, setConfirmDel] = useState<Tag | null>(null)
  const [newName, setNewName] = useState('')
  const filtered = sortTasks(tasks.filter(t => active ? t.tags.includes(active) : false))

  return (
    <div className='h-full flex flex-col'>
      <div className='border-b px-4 flex items-center gap-2 h-12'>
        {(['view', 'manage'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={cn('px-3 py-1.5 rounded-lg text-sm capitalize transition', tab === t ? 'bg-[hsl(var(--accent))] font-semibold' : 'text-zinc-500 hover:bg-[hsl(var(--accent))]')}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'view' ? (
        <div className='grid md:grid-cols-[240px_1fr] flex-1 min-h-0'>
          <div className='border-b md:border-b-0 md:border-r p-4 space-y-1 overflow-y-auto'>
            {tags.length === 0 && <div className='text-xs text-zinc-500'>No tags yet. Go to the Manage tab to add one.</div>}
            {tags.map(t => (
              <button key={t.id} onClick={() => setActive(t.id)} className={cn('w-full flex items-center gap-2 rounded-xl px-3 py-2 text-sm', active === t.id ? 'bg-zinc-100 dark:bg-zinc-800' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800')}>
                <span className='h-2 w-2 rounded-full' style={{ background: t.color }} />
                {t.name}
                <span className='ml-auto text-[10px] text-zinc-500'>{tasks.filter(x => x.tags.includes(t.id)).length}</span>
              </button>
            ))}
          </div>
          <div className='p-6 overflow-y-auto'>
            <TaskList tasks={filtered} empty='Pick a tag' emptyDesc='Select a tag to see related tasks.' />
          </div>
        </div>
      ) : (
        <div className='p-6 overflow-y-auto flex-1 min-h-0'>
          {confirmDel && <DeleteConfirm title='Delete tag' name={confirmDel.name} onClose={() => setConfirmDel(null)} onConfirm={() => deleteTag(confirmDel.id)} />}
          <div className='max-w-2xl space-y-4'>
            <Card>
              <div className='text-sm font-semibold mb-3'>Add a tag</div>
              <div className='flex gap-2'>
                <input className='input flex-1' placeholder='Tag name' value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && newName.trim()) { addTag(newName.trim()); setNewName('') } }} />
                <button className='btn btn-primary' disabled={!newName.trim()} onClick={() => { addTag(newName.trim()); setNewName('') }}><Plus className='h-4 w-4' /> Add</button>
              </div>
            </Card>
            <Card>
              <div className='text-sm font-semibold mb-3'>Manage tags</div>
              {tags.length === 0 && <div className='text-xs text-zinc-500'>No tags yet.</div>}
              <div className='space-y-2'>
                {tags.map(t => (
                  <div key={t.id} className='flex items-center gap-2'>
                    <input type='color' className='h-9 w-10 border rounded cursor-pointer bg-transparent' value={t.color} onChange={e => updateTag(t.id, { color: e.target.value })} />
                    <input className='input flex-1' value={t.name} onChange={e => updateTag(t.id, { name: e.target.value })} />
                    <span className='text-xs text-zinc-500 w-12 text-right'>{tasks.filter(x => x.tags.includes(t.id)).length} tasks</span>
                    <button className='btn btn-ghost text-rose-600' onClick={() => setConfirmDel(t)}>
                      <Trash2 className='h-4 w-4' />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

function SettingsPage() {
  const ui = useUI()
  return (
    <div className='p-6 max-w-3xl space-y-6 overflow-y-auto h-full'>
      <Card>
        <div className='text-sm font-semibold mb-3'>Appearance</div>
        <div className='grid grid-cols-3 gap-2'>
          {(['light', 'dark', 'system'] as const).map(m => (
            <button key={m} onClick={() => ui.set({ theme: m })} className={cn('panel p-4 text-sm capitalize', ui.theme === m && 'ring-2 ring-indigo-500/30')}>{m}</button>
          ))}
        </div>
      </Card>
      <Card>
        <div className='text-sm font-semibold mb-3'>Keyboard shortcuts</div>
        <div className='space-y-2 text-sm text-zinc-500'>
          <div>⌘K — command palette</div>
          <div>⌘N — quick add</div>
          <div>Drag & drop — reorder tasks and projects</div>
        </div>
      </Card>
      <Card>
        <div className='text-sm font-semibold mb-3'>Local data</div>
        <button className='btn btn-secondary' onClick={() => { localStorage.removeItem('orbit-data'); location.reload() }}>
          <Trash2 className='h-4 w-4' />Reset demo data
        </button>
      </Card>
    </div>
  )
}

function ProjectsPage() {
  const projects = useData(s => s.projects)
  const tasks = useData(s => s.tasks)
  return (
    <div className='p-6 overflow-y-auto h-full'>
      <div className='grid lg:grid-cols-3 md:grid-cols-2 gap-4'>
        {projects.map(p => {
          const items = tasks.filter(t => t.projectId === p.id && !t.archived)
          const done = items.filter(t => t.status === 'done').length
          const pct = items.length ? Math.round(done / items.length * 100) : 0
          return (
            <NavLink key={p.id} to={`/projects/${p.id}`} className='panel p-4 block hover:shadow-sm transition'>
              <div className='flex items-start gap-3'>
                <IconProject name={p.icon} color={p.color} />
                <div className='flex-1 min-w-0'>
                  <div className='flex items-center gap-2'>
                    <div className='text-sm font-semibold truncate'>{p.name}</div>
                    {p.favorite && <Star className='h-3 w-3 fill-amber-400 text-amber-400' />}
                  </div>
                  <div className='mt-1 text-xs text-zinc-500'>{p.description || 'Project workspace'}</div>
                  <div className='mt-3 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden'>
                    <div className='h-full' style={{ width: `${pct}%`, background: p.color }} />
                  </div>
                </div>
              </div>
            </NavLink>
          )
        })}
      </div>
    </div>
  )
}

function KanbanTaskCard({ task, onDragStart }: { task: Task; onDragStart: (id: string) => void }) {
  const setUI = useUI(s => s.set)
  const toggleFav = useData(s => s.toggleFav)
  const projects = useData(s => s.projects)
  const tags = useData(s => s.tags)
  const flows = useData(s => s.flows)
  const deleteTask = useData(s => s.deleteTask)
  const updateTask = useData(s => s.updateTask)
  const navigate = useNavigate()
  const ctx = useContextMenu()
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const tg = tags.filter(t => task.tags.includes(t.id))
  const openMenu = (e: React.MouseEvent) => {
    ctx.open(e, buildTaskMenu(task, {
      projects, flows, navigate,
      onRename: () => setRenaming(true),
      onCopyLink: () => { try { navigator.clipboard?.writeText(window.location.origin + '/?task=' + task.id) } catch {} },
      onOpenNewTab: () => window.open(window.location.origin + '/?task=' + task.id, '_blank'),
      onDelete: () => setConfirming(true),
    }))
  }
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', task.id)
        e.dataTransfer.effectAllowed = 'move'
        onDragStart(task.id)
      }}
      onContextMenu={openMenu}
      onClick={() => setUI({ selected: task.id, details: true })}
      className='panel p-3 cursor-grab active:cursor-grabbing hover:shadow-sm transition'
    >
      {ctx.node}
      {renaming && <NamePrompt title='Rename task' initial={task.title} label='Title' onClose={() => setRenaming(false)} onSave={(v) => updateTask(task.id, { title: v })} />}
      {confirming && <DeleteConfirm title='Delete task' name={task.title} onClose={() => setConfirming(false)} onConfirm={() => deleteTask(task.id)} />}
      <div className='flex items-start gap-2'>
        <div className='text-sm font-medium flex-1'>{task.title}</div>
        <TaskFlowBadge taskId={task.id} compact />
        <button onClick={e => { e.stopPropagation(); toggleFav(task.id) }}>
          <Star className={cn('h-4 w-4', task.favorite ? 'fill-amber-400 text-amber-400' : 'text-zinc-400')} />
        </button>
      </div>
      <div className='mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-500'>
        {task.dueDate && <span className={cn('inline-flex items-center gap-1', overdue(task) && 'text-rose-600')}><CalendarDays className='h-3 w-3' />{format(parseISO(task.dueDate), 'MMM d')}</span>}
        {priorityBadge(task.priority)}
        {tg.slice(0, 2).map(t => <span key={t.id} className='badge bg-black/5 dark:bg-white/5'><span className='h-1.5 w-1.5 rounded-full' style={{ background: t.color }} />{t.name}</span>)}
      </div>
    </div>
  )
}

function ProjectPage() {
  const { id } = useParams()
  const data = useData()
  const p = data.projects.find(x => x.id === id)
  if (!p) return <Navigate to='/projects' replace />
  const allTasks = sortTasks(data.tasks.filter(t => t.projectId === p.id && !t.parentId && !t.archived))
  // Kanban grouping
  const kanbanGroups: { key: Status; label: string }[] = [
    { key: 'not_started', label: 'Not Started' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'blocked', label: 'Blocked' },
    { key: 'done', label: 'Done' },
  ]
  const setUI = useUI(s => s.set)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<Status | null>(null)

  const handleDrop = (status: Status) => (e: React.DragEvent) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain') || draggingId
    if (id) data.updateTask(id, { status })
    setDraggingId(null); setOverCol(null)
  }

  return (
    <div className='grid lg:grid-cols-[420px_1fr] h-full'>
      <div className='border-b lg:border-b-0 lg:border-r overflow-y-auto p-6'>
        <div className='flex items-center gap-3 mb-4'>
          <IconProject name={p.icon} color={p.color} />
          <div>
            <div className='text-lg font-semibold'>{p.name}</div>
            <div className='text-xs text-zinc-500'>{p.description || 'Project workspace'}</div>
          </div>
        </div>

        {/* Mini Kanban with HTML5 drag-and-drop (drag tasks between status columns) */}
        <div className='space-y-4'>
          {kanbanGroups.map(g => {
            const items = allTasks.filter(t => t.status === g.key)
            const isOver = overCol === g.key
            return (
              <div key={g.key}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overCol !== g.key) setOverCol(g.key) }}
                onDragLeave={() => setOverCol(s => s === g.key ? null : s)}
                onDrop={handleDrop(g.key)}
              >
                <div className='mb-2 flex items-center justify-between'>
                  <div className='text-[11px] uppercase tracking-wider text-zinc-500 flex items-center gap-2'>
                    <span className={cn('h-1.5 w-1.5 rounded-full', statusMeta[g.key].dot)} />
                    {g.label}
                    <span className='text-zinc-400'>{items.length}</span>
                  </div>
                </div>
                {items.length === 0
                  ? <div className={cn('kanban-empty', isOver && 'bg-indigo-500/10 border-indigo-500/40')}>
                      <div className='font-medium text-zinc-500'>{isOver ? 'Drop to move here' : 'No tasks yet'}</div>
                      <div className='mt-1 text-[11px]'>Drag a task here, or
                        <button className='ml-1 text-indigo-600 hover:underline' onClick={() => setUI({ quick: true })}>create one</button>
                      </div>
                    </div>
                  : <div className={cn('space-y-2 rounded-xl transition', isOver && 'bg-indigo-500/5 ring-2 ring-indigo-500/30 p-1')}>
                      {items.map(t => <KanbanTaskCard key={t.id} task={t} onDragStart={setDraggingId} />)}
                    </div>
                }
              </div>
            )
          })}
        </div>
      </div>
      <div className='overflow-y-auto p-6'>
        <div className='flex items-center justify-between mb-3'>
          <div className='text-sm font-semibold'>Documentation</div>
          <div className='text-xs text-emerald-600'>Autosave mock</div>
        </div>
        <textarea
          value={p.documentation}
          onChange={e => data.updateProject(p.id, { documentation: e.target.value })}
          className='input h-[calc(100vh-200px)] resize-none font-mono text-[13px] leading-6 py-3'
        />
      </div>
    </div>
  )
}

function CalendarPage() {
  const tasks = useData(s => s.tasks)
  const addTask = useData(s => s.addTask)
  const updateTask = useData(s => s.updateTask)
  const setUI = useUI(s => s.set)
  const [view, setView] = useState<View>(Views.WEEK)
  const [date, setDate] = useState(new Date())
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const events = tasks.filter(t => t.dueDate && !t.archived).map(t => {
    const [y, m, dv] = t.dueDate!.split('-').map(Number)
    let start = new Date(y, m - 1, dv, 9, 0)
    if (t.time) { const [h, mm] = t.time.split(':').map(Number); start = new Date(y, m - 1, dv, h, mm) }
    const end = new Date(start.getTime() + (t.estimatedMinutes || 60) * 60000)
    return { title: t.title, start, end, allDay: !t.time, resource: t } as Event & { resource: Task }
  })

  /* ---- Calendar drag-and-drop: HTML5 wiring on rendered events + day cells.
     We attach listeners after each render via a ref'd container, so dragging
     an event onto a different day cell updates the task's dueDate.        ---- */
  const calRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = calRef.current
    if (!root) return
    const evNodes = Array.from(root.querySelectorAll('.rbc-event')) as HTMLElement[]
    const dayBgs = Array.from(root.querySelectorAll('.rbc-day-bg, .rbc-date-cell, .rbc-time-slot, .rbc-month-row')) as HTMLElement[]

    const onEvDragStart = (e: DragEvent) => {
      const el = e.currentTarget as HTMLElement
      const id = el.getAttribute('data-task-id')
      if (!id || !e.dataTransfer) return
      e.dataTransfer.setData('text/plain', id)
      e.dataTransfer.effectAllowed = 'move'
      setDraggingId(id)
    }
    evNodes.forEach((el, idx) => {
      const task = events[idx]?.resource as Task | undefined
      if (!task) return
      el.setAttribute('draggable', 'true')
      el.setAttribute('data-task-id', task.id)
      el.addEventListener('dragstart', onEvDragStart)
    })

    const onOver = (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move' }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      const el = e.currentTarget as HTMLElement
      const id = e.dataTransfer?.getData('text/plain') || draggingId
      if (!id) return
      // Try data-date attribute first (rbc-date-cell), then derive from row/day
      let iso = el.getAttribute('data-date') || ''
      if (!iso) {
        // Walk up to find a day node carrying its date
        const dayEl = el.closest('[data-date]') as HTMLElement | null
        if (dayEl) iso = dayEl.getAttribute('data-date') || ''
      }
      if (iso) updateTask(id, { dueDate: iso })
      setDraggingId(null)
    }
    dayBgs.forEach(el => {
      el.addEventListener('dragover', onOver)
      el.addEventListener('drop', onDrop)
    })
    return () => {
      evNodes.forEach(el => el.removeEventListener('dragstart', onEvDragStart))
      dayBgs.forEach(el => {
        el.removeEventListener('dragover', onOver)
        el.removeEventListener('drop', onDrop)
      })
    }
  })

  // Tag every visible day cell with its ISO date so drop handlers know where to drop.
  useEffect(() => {
    const root = calRef.current
    if (!root) return
    // react-big-calendar renders day cells with role="button"/aria-label like "Mon Jun 24 2024".
    // We tag them by computing dates from the visible week/month.
    // Simpler: enumerate `.rbc-date-cell` siblings and assign date by their textual day number plus current view month.
    const cells = Array.from(root.querySelectorAll('.rbc-date-cell')) as HTMLElement[]
    if (cells.length === 0) return
    // Month view: start from first day of week containing first of month.
    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1)
    const wkStart = startOfWeek(monthStart, { weekStartsOn: 1 })
    cells.forEach((el, i) => {
      const day = addDays(wkStart, i)
      el.setAttribute('data-date', format(day, 'yyyy-MM-dd'))
    })
  })

  return (
    <div className='p-6 h-full flex flex-col gap-4'>
      <div className='flex items-center gap-2 flex-wrap'>
        <button className='btn btn-secondary' onClick={() => setDate(new Date())}>Today</button>
        <button className='btn btn-ghost' onClick={() => setDate(addDays(date, view === Views.DAY ? -1 : view === Views.WEEK ? -7 : -30))}><ChevronLeft className='h-4 w-4' /></button>
        <button className='btn btn-ghost' onClick={() => setDate(addDays(date, view === Views.DAY ? 1 : view === Views.WEEK ? 7 : 30))}><ChevronRight className='h-4 w-4' /></button>
        <div className='text-sm font-semibold'>{format(date, view === Views.MONTH ? 'MMMM yyyy' : 'MMM d, yyyy')}</div>
        <div className='ml-auto flex gap-1 flex-wrap'>
          {([Views.DAY, Views.WEEK, Views.MONTH, Views.AGENDA] as View[]).map(v => (
            <button key={v} className={cn('btn btn-secondary capitalize', view === v && 'bg-zinc-200 dark:bg-zinc-700')} onClick={() => setView(v)}>
              {v === Views.DAY ? 'Day' : v}
            </button>
          ))}
        </div>
      </div>
      <div className='min-h-0 flex-1' ref={calRef}>
        <BigCalendar
          localizer={localizer}
          events={events}
          startAccessor='start'
          endAccessor='end'
          view={view}
          onView={setView}
          date={date}
          onNavigate={setDate}
          views={['day', 'week', 'month', 'agenda']}
          selectable
          style={{ height: '100%' }}
          onSelectEvent={(e: Event & { resource: Task }) => setUI({ selected: e.resource.id, details: true })}
          onSelectSlot={(slot: { start: Date }) => {
            const title = prompt('Task title')
            if (title) addTask({ title, dueDate: format(slot.start, 'yyyy-MM-dd'), time: format(slot.start, 'HH:mm') })
          }}
          eventPropGetter={(e: Event & { resource: Task }) => {
            const task = e.resource as Task
            const hex = priorityMeta[task.priority].hex
            const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
            return {
              style: {
                background: isDark ? hex + '33' : hex + '22',
                borderLeft: `3px solid ${hex}`,
                color: 'inherit',
              }
            }
          }}
        />
      </div>
    </div>
  )
}

/* ============================================================
   TaskFlow — list page + canvas
   ============================================================ */
function TaskFlowPage() {
  const flows = useData(s => s.flows)
  const addFlow = useData(s => s.addFlow)
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [detail, setDetail] = useState('')

  return (
    <div className='p-6 overflow-y-auto h-full'>
      <div className='flex items-center justify-between mb-6'>
        <div>
          <div className='text-lg font-semibold'>TaskFlow</div>
          <div className='text-xs text-zinc-500'>Visualise relationships between tasks. Each flow is a canvas you can grow.</div>
        </div>
        <button className='btn btn-primary' onClick={() => setCreating(true)}><Plus className='h-4 w-4' /> Create flow</button>
      </div>

      {creating && createPortal(
        <>
          <div className='popup-overlay' onClick={() => setCreating(false)} />
          <div className='popup-shell panel p-0' style={{ maxWidth: 520 }}>
            <div className='p-4 border-b text-sm font-semibold'>Create a new flow</div>
            <div className='p-4 space-y-3'>
              <div className='space-y-1'>
                <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Name</div>
                <input autoFocus className='input' placeholder='e.g. Product launch flow' value={name} onChange={e => setName(e.target.value)} />
              </div>
              <div className='space-y-1'>
                <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Detail</div>
                <textarea className='input h-24 py-2' placeholder='Optional: short description of what this flow is about' value={detail} onChange={e => setDetail(e.target.value)} />
              </div>
            </div>
            <div className='flex items-center justify-end gap-2 px-4 py-3 border-t bg-zinc-50 dark:bg-zinc-900'>
              <button className='btn btn-secondary' onClick={() => setCreating(false)}>Cancel</button>
              <button className='btn btn-primary' disabled={!name.trim()} onClick={() => {
                const id = addFlow(name.trim(), detail.trim())
                setCreating(false); setName(''); setDetail('')
                navigate(`/taskflow/${id}`)
              }}>Create flow</button>
            </div>
          </div>
        </>,
        document.body
      )}

      {flows.length === 0
        ? <Empty
            title='No flows yet'
            desc='A flow is a clean creative wireflow between tasks. Create one to visualise how tasks connect.'
            icon={Workflow}
            action={<button className='btn btn-primary' onClick={() => setCreating(true)}><Plus className='h-4 w-4' /> Create flow</button>}
          />
        : <div className='grid sm:grid-cols-2 lg:grid-cols-3 gap-4'>
            {flows.map(f => <FlowCard key={f.id} flow={f} />)}
          </div>
      }
    </div>
  )
}

function FlowCard({ flow }: { flow: Flow }) {
  const data = useData()
  const navigate = useNavigate()
  const ctx = useContextMenu()
  const [renaming, setRenaming] = useState(false)
  const [editingDetail, setEditingDetail] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const openMenu = (e: React.MouseEvent) => {
    ctx.open(e, [
      { kind: 'item', label: 'Open canvas', icon: <Workflow className='h-3.5 w-3.5' />, onClick: () => navigate(`/taskflow/${flow.id}`) },
      { kind: 'item', label: 'Rename', icon: <Pencil className='h-3.5 w-3.5' />, onClick: () => setRenaming(true) },
      { kind: 'item', label: 'Edit detail', icon: <BookOpen className='h-3.5 w-3.5' />, onClick: () => setEditingDetail(true) },
      { kind: 'separator' },
      { kind: 'item', label: 'Delete flow…', icon: <Trash2 className='h-3.5 w-3.5' />, danger: true, onClick: () => setConfirming(true) },
    ])
  }

  return (
    <div className='panel p-4 cursor-pointer hover:shadow-sm transition' onClick={() => navigate(`/taskflow/${flow.id}`)} onContextMenu={openMenu}>
      {ctx.node}
      {renaming && <NamePrompt title='Rename flow' initial={flow.name} label='Name' onClose={() => setRenaming(false)} onSave={(v) => data.updateFlow(flow.id, { name: v })} />}
      {editingDetail && <NamePrompt title='Edit flow detail' initial={flow.detail} label='Detail' onClose={() => setEditingDetail(false)} onSave={(v) => data.updateFlow(flow.id, { detail: v })} />}
      {confirming && <DeleteConfirm title='Delete flow' name={flow.name} onClose={() => setConfirming(false)} onConfirm={() => data.deleteFlow(flow.id)} />}
      <div className='flex items-start gap-3'>
        <div className='h-10 w-10 rounded-xl flex items-center justify-center' style={{ background: '#6366f122' }}>
          <Workflow className='h-5 w-5 text-indigo-500' />
        </div>
        <div className='flex-1 min-w-0'>
          <div className='flex items-center gap-2'>
            <div className='text-sm font-semibold truncate'>{flow.name}</div>
            <button className='ml-auto opacity-60 hover:opacity-100' onClick={(e) => { e.preventDefault(); e.stopPropagation(); openMenu(e) }}><MoreHorizontal className='h-3.5 w-3.5' /></button>
          </div>
          <div className='mt-1 text-xs text-zinc-500 line-clamp-2'>{flow.detail || 'No detail. Open the flow to add tasks and links.'}</div>
          <div className='mt-3 flex items-center gap-3 text-[11px] text-zinc-500'>
            <span className='inline-flex items-center gap-1'><ListChecks className='h-3 w-3' />{flow.nodes.length} tasks</span>
            <span className='inline-flex items-center gap-1'><GitBranch className='h-3 w-3' />{flow.edges.length} links</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* Flow canvas — zoomable SVG, drag to pan, scroll/pinch to zoom, drag-from-handle to link
   FIX: hooks declared BEFORE any conditional return (Rules of Hooks). Mouse drag/pan now
   uses document-level listeners with proper cleanup so a fast drag that leaves the canvas
   no longer unmounts/re-mounts handlers mid-gesture and crashes the whole app. */
function FlowCanvasPage() {
  const { id } = useParams()
  const data = useData()
  const navigate = useNavigate()
  const flow = data.flows.find(f => f.id === id)

  // ---- ALL HOOKS FIRST (Rules of Hooks) ----
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const dragNode = useRef<{ id: string; ox: number; oy: number; nx: number; ny: number; flowId: string } | null>(null)
  const panRef = useRef<{ ox: number; oy: number; sx: number; sy: number } | null>(null)
  const linkRef = useRef<{ from: string; lx: number; ly: number } | null>(null)
  const [linkPreview, setLinkPreview] = useState<{ from: string; tx: number; ty: number } | null>(null)
  const [isPanning, setIsPanning] = useState(false)
  const pinchRef = useRef<{ d: number; k: number } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef(view)
  const flowIdRef = useRef<string | undefined>(flow?.id)
  const [addOpen, setAddOpen] = useState(false)
  const [editingFlow, setEditingFlow] = useState(false)

  // Keep refs in sync — used inside document-level listeners that read latest values.
  useEffect(() => { viewRef.current = view }, [view])
  useEffect(() => { flowIdRef.current = flow?.id }, [flow?.id])

  const screenToWorld = (sx: number, sy: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return { x: sx, y: sy }
    const v = viewRef.current
    return { x: (sx - rect.left - v.x) / v.k, y: (sy - rect.top - v.y) / v.k }
  }

  // ---- Wheel zoom: attached non-passively via native listener so preventDefault works ----
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const v = viewRef.current
      const delta = -e.deltaY * 0.0015
      const nextK = Math.min(3, Math.max(0.25, v.k * (1 + delta)))
      const cx = e.clientX - rect.left, cy = e.clientY - rect.top
      const wx = (cx - v.x) / v.k, wy = (cy - v.y) / v.k
      const nx = cx - wx * nextK, ny = cy - wy * nextK
      setView({ x: nx, y: ny, k: nextK })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // ---- Global mouse listeners — robust drag/pan that survives leaving the canvas ----
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      try {
        if (panRef.current) {
          const dx = e.clientX - panRef.current.ox
          const dy = e.clientY - panRef.current.oy
          setView(v => ({ ...v, x: panRef.current!.sx + dx, y: panRef.current!.sy + dy }))
          return
        }
        if (dragNode.current) {
          const v = viewRef.current
          const dn = dragNode.current
          const fid = flowIdRef.current
          if (!fid || fid !== dn.flowId) { dragNode.current = null; return }
          const dx = (e.clientX - dn.ox) / v.k
          const dy = (e.clientY - dn.oy) / v.k
          data.updateFlowNode(fid, dn.id, { x: dn.nx + dx, y: dn.ny + dy })
          return
        }
        if (linkRef.current) {
          const w = screenToWorld(e.clientX, e.clientY)
          setLinkPreview({ from: linkRef.current.from, tx: w.x, ty: w.y })
        }
      } catch {
        // Defensive: never let a transient error during drag tear down the whole app.
        panRef.current = null
        dragNode.current = null
        linkRef.current = null
        setLinkPreview(null)
        setIsPanning(false)
      }
    }
    const handleUp = (e: MouseEvent) => {
      try {
        const wasPanning = !!panRef.current
        panRef.current = null
        dragNode.current = null
        if (wasPanning) setIsPanning(false)
        if (linkRef.current) {
          const fid = flowIdRef.current
          const targetEl = (e.target as HTMLElement | null)?.closest?.('[data-node]') as HTMLElement | null
          if (targetEl && fid) {
            const toId = targetEl.getAttribute('data-node')
            if (toId && toId !== linkRef.current.from) data.addFlowEdge(fid, linkRef.current.from, toId)
          }
          linkRef.current = null
          setLinkPreview(null)
        }
      } catch {
        panRef.current = null
        dragNode.current = null
        linkRef.current = null
        setLinkPreview(null)
        setIsPanning(false)
      }
    }
    const handleBlur = () => {
      panRef.current = null
      dragNode.current = null
      linkRef.current = null
      setLinkPreview(null)
      setIsPanning(false)
    }
    document.addEventListener('mousemove', handleMove)
    document.addEventListener('mouseup', handleUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      document.removeEventListener('mousemove', handleMove)
      document.removeEventListener('mouseup', handleUp)
      window.removeEventListener('blur', handleBlur)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- Conditional render AFTER all hooks ----
  if (!flow) return <Navigate to='/taskflow' replace />

  const onMouseDown = (e: React.MouseEvent) => {
    // Only pan when clicking the empty SVG/background area.
    const target = e.target as HTMLElement | null
    if (target?.closest?.('[data-node]')) return
    if (target?.closest?.('[data-handle]')) return
    panRef.current = { ox: e.clientX, oy: e.clientY, sx: view.x, sy: view.y }
    setIsPanning(true)
  }

  // Touch pinch zoom
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]]
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      if (!pinchRef.current) { pinchRef.current = { d: dist, k: view.k }; return }
      const k = Math.min(3, Math.max(0.25, pinchRef.current.k * (dist / pinchRef.current.d)))
      setView(v => ({ ...v, k }))
    }
  }
  const onTouchEnd = () => { pinchRef.current = null }

  return (
    <div className='h-full flex flex-col'>
      <div className='h-12 border-b px-4 flex items-center gap-2'>
        <button className='btn btn-ghost' onClick={() => navigate('/taskflow')}><ChevronLeft className='h-4 w-4' /></button>
        <div className='font-semibold text-sm'>{flow.name}</div>
        <div className='text-xs text-zinc-500 truncate hidden md:block'>{flow.detail}</div>
        <div className='ml-auto flex items-center gap-1'>
          <button className='btn btn-ghost' onClick={() => setEditingFlow(true)}><Pencil className='h-4 w-4' /></button>
          <button className='btn btn-primary' onClick={() => setAddOpen(true)}><Plus className='h-4 w-4' /> Add task</button>
        </div>
      </div>

      {editingFlow && <NamePrompt title='Edit flow detail' initial={flow.detail} label='Detail' onClose={() => setEditingFlow(false)} onSave={(v) => data.updateFlow(flow.id, { detail: v })} />}
      {addOpen && <AddTaskToFlowDialog flowId={flow.id} onClose={() => setAddOpen(false)} />}

      <div
        ref={containerRef}
        className='relative flex-1 min-h-0 overflow-hidden flow-canvas-bg flow-canvas-grid select-none'
        onMouseDown={onMouseDown}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{ cursor: isPanning ? 'grabbing' : 'grab', touchAction: 'none' }}
      >
        {/* Zoom HUD */}
        <div className='absolute right-3 top-3 z-10 flex items-center gap-1 panel p-1'>
          <button className='btn btn-ghost h-8 w-8 !p-0 !rounded-lg justify-center' onClick={() => setView(v => ({ ...v, k: Math.max(0.25, v.k - 0.2) }))}><Minus className='h-3.5 w-3.5' /></button>
          <div className='text-[11px] tabular-nums w-10 text-center text-zinc-500'>{Math.round(view.k * 100)}%</div>
          <button className='btn btn-ghost h-8 w-8 !p-0 !rounded-lg justify-center' onClick={() => setView(v => ({ ...v, k: Math.min(3, v.k + 0.2) }))}><Plus className='h-3.5 w-3.5' /></button>
          <button className='btn btn-ghost h-8 w-8 !p-0 !rounded-lg justify-center' onClick={() => setView({ x: 0, y: 0, k: 1 })} title='Reset view'><Maximize2 className='h-3.5 w-3.5' /></button>
        </div>

        {flow.nodes.length === 0 && (
          <div className='absolute inset-0 flex items-center justify-center pointer-events-none'>
            <div className='text-center pointer-events-auto'>
              <div className='h-14 w-14 mx-auto rounded-2xl flex items-center justify-center' style={{ background: '#6366f122' }}>
                <Workflow className='h-7 w-7 text-indigo-500' />
              </div>
              <div className='mt-3 text-sm font-semibold'>Empty canvas</div>
              <div className='mt-1 text-xs text-zinc-500'>Add the first task to start wiring the flow.</div>
              <button className='mt-4 btn btn-primary' onClick={() => setAddOpen(true)}><Plus className='h-4 w-4' /> Add task</button>
            </div>
          </div>
        )}

        <svg width='100%' height='100%' style={{ display: 'block' }}>
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {/* edges */}
            {flow.edges.map(e => {
              const a = flow.nodes.find(n => n.id === e.from)
              const b = flow.nodes.find(n => n.id === e.to)
              if (!a || !b) return null
              const ax = a.x + 200, ay = a.y + 32
              const bx = b.x, by = b.y + 32
              const dx = Math.max(40, Math.abs(bx - ax) / 2)
              return (
                <g key={e.id}>
                  <path d={`M ${ax} ${ay} C ${ax + dx} ${ay}, ${bx - dx} ${by}, ${bx} ${by}`}
                    fill='none' stroke='hsl(220 9% 60% / 0.7)' strokeWidth={1.6 / view.k}
                    onDoubleClick={() => data.removeFlowEdge(flow.id, e.id)} />
                  <circle cx={bx} cy={by} r={3 / view.k} fill='hsl(220 9% 60%)' />
                </g>
              )
            })}
            {linkPreview && (() => {
              const a = flow.nodes.find(n => n.id === linkPreview.from); if (!a) return null
              const ax = a.x + 200, ay = a.y + 32
              return <path d={`M ${ax} ${ay} L ${linkPreview.tx} ${linkPreview.ty}`} fill='none' stroke='hsl(238 84% 67%)' strokeWidth={1.8 / view.k} strokeDasharray={`${6 / view.k} ${4 / view.k}`} />
            })()}

            {/* nodes */}
            {flow.nodes.map(n => {
              const task = data.tasks.find(t => t.id === n.taskId)
              const project = task ? data.projects.find(p => p.id === task.projectId) : undefined
              return (
                <g key={n.id} data-node={n.id} transform={`translate(${n.x},${n.y})`}
                  onMouseDown={(e) => {
                    e.stopPropagation()
                    dragNode.current = { id: n.id, ox: e.clientX, oy: e.clientY, nx: n.x, ny: n.y, flowId: flow.id }
                  }}
                  onDoubleClick={() => task && useUI.getState().set({ selected: task.id, details: true })}
                  style={{ cursor: 'grab' }}
                >
                  <rect width={200} height={64} rx={12}
                    fill='hsl(var(--card))' stroke={task?.status === 'done' ? 'hsl(160 60% 45%)' : 'hsl(var(--border))'} strokeWidth={1.2} />
                  <foreignObject x={0} y={0} width={200} height={64}>
                    <div style={{ padding: '8px 12px', width: '100%', height: '100%', overflow: 'hidden', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'hsl(var(--foreground))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: task?.status === 'done' ? 'line-through' : 'none', opacity: task?.status === 'done' ? 0.7 : 1 }}>
                        {task?.title || 'Missing task'}
                      </div>
                      <div style={{ marginTop: 4, fontSize: 10, color: 'hsl(var(--muted-foreground))', display: 'flex', alignItems: 'center', gap: 6 }}>
                        {project && <><span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: 999, background: project.color }} />{project.name}</>}
                        {!project && task && <span>No project</span>}
                      </div>
                    </div>
                  </foreignObject>

                  {/* delete handle */}
                  <g transform='translate(184,-8)' style={{ cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); data.removeNodeFromFlow(flow.id, n.id) }}>
                    <circle r={9} fill='hsl(var(--background))' stroke='hsl(var(--border))' />
                    <line x1={-3} y1={-3} x2={3} y2={3} stroke='hsl(0 70% 55%)' strokeWidth={1.4} />
                    <line x1={-3} y1={3} x2={3} y2={-3} stroke='hsl(0 70% 55%)' strokeWidth={1.4} />
                  </g>
                  {/* link handle (drag to another node to create an edge) */}
                  <g data-handle='out' transform='translate(200,32)' style={{ cursor: 'crosshair' }}
                    onMouseDown={(e) => {
                      e.stopPropagation()
                      const w = screenToWorld(e.clientX, e.clientY)
                      linkRef.current = { from: n.id, lx: w.x, ly: w.y }
                      setLinkPreview({ from: n.id, tx: w.x, ty: w.y })
                    }}>
                    <circle r={6} fill='hsl(238 84% 67%)' />
                    <circle r={3} fill='white' />
                  </g>
                </g>
              )
            })}
          </g>
        </svg>
      </div>
    </div>
  )
}

function AddTaskToFlowDialog({ flowId, onClose }: { flowId: string; onClose: () => void }) {
  const tasks = useData(s => s.tasks).filter(t => !t.archived)
  const flows = useData(s => s.flows)
  const flow = flows.find(f => f.id === flowId)
  const addTaskToFlow = useData(s => s.addTaskToFlow)
  const [q, setQ] = useState('')
  const filtered = tasks.filter(t => !q || t.title.toLowerCase().includes(q.toLowerCase()))
  const inFlow = (taskId: string) => flow?.nodes.some(n => n.taskId === taskId)
  return createPortal(
    <>
      <div className='popup-overlay' onClick={onClose} />
      <div className='popup-shell panel p-0'>
        <div className='border-b px-4 flex items-center gap-2'>
          <Search className='h-4 w-4 text-zinc-500 shrink-0' />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} className='h-12 flex-1 min-w-0 bg-transparent outline-none text-sm' placeholder='Search a task to add to this flow…' />
          <button className='btn btn-ghost' onClick={onClose}><X className='h-4 w-4' /></button>
        </div>
        <div className='popup-body p-2 scrollbar-thin'>
          {filtered.length === 0 && <div className='px-3 py-6 text-xs text-zinc-500 text-center'>No tasks match.</div>}
          {filtered.map(t => {
            const already = inFlow(t.id)
            return <button key={t.id} disabled={already}
              onClick={() => { addTaskToFlow(flowId, t.id); onClose() }}
              className={cn('w-full flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-left', already ? 'opacity-50' : 'hover:bg-[hsl(var(--accent))]')}>
              <ListChecks className='h-4 w-4 text-zinc-500' />
              <span className='flex-1 truncate'>{t.title}</span>
              {already && <span className='text-[10px] text-zinc-500'>Already in flow</span>}
            </button>
          })}
        </div>
      </div>
    </>,
    document.body
  )
}

/* ============================================================
   Quick Add / Command / Filters (popup fix)
   ============================================================ */
const schema = z.object({
  title: z.string().min(1),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  projectId: z.string().optional(),
  dueDate: z.string().optional(),
  time: z.string().optional(),
})
type QuickForm = z.infer<typeof schema>

function QuickAdd() {
  const ui = useUI()
  const addTask = useData(s => s.addTask)
  const projects = useData(s => s.projects)
  const { control, register, handleSubmit, watch, setValue, reset } = useForm<QuickForm>({ resolver: zodResolver(schema), defaultValues: { title: '', priority: 'medium', projectId: '' } })
  const title = watch('title')
  const parsed = parseNL(title || '')
  useEffect(() => { if (ui.quick) reset() }, [ui.quick, reset])

  return (
    <AnimatePresence>
      {ui.quick && (
        <>
          <motion.div className='popup-overlay' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => ui.set({ quick: false })} />
          <motion.div
            className='popup-shell popup-shell-quick panel p-0'
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
          >
            <form onSubmit={handleSubmit(v => {
              const nl = parseNL(v.title)
              addTask({ title: nl.title, dueDate: v.dueDate || nl.dueDate, time: v.time || nl.time, priority: v.priority || nl.priority, projectId: v.projectId || undefined })
              ui.set({ quick: false })
            })}>
              <div className='p-4 border-b'>
                <input {...register('title')} autoFocus className='w-full bg-transparent text-base font-semibold outline-none' placeholder='Design homepage tomorrow 2pm !high' />
              </div>
              {(parsed.dueDate || parsed.time || parsed.priority) && (
                <div className='px-4 py-2 text-xs text-zinc-500 flex flex-wrap gap-3 border-b bg-zinc-50 dark:bg-zinc-900'>
                  <span className='inline-flex items-center gap-1'><Sparkles className='h-3 w-3' /> Parsed</span>
                  {parsed.dueDate && <span>{parsed.dueDate}</span>}
                  {parsed.time && <span>{parsed.time}</span>}
                  {parsed.priority && <span className={priorityMeta[parsed.priority].color}>{priorityMeta[parsed.priority].label}</span>}
                  <button type='button' className='ml-auto text-indigo-600' onClick={() => {
                    if (parsed.dueDate) setValue('dueDate', parsed.dueDate)
                    if (parsed.time) setValue('time', parsed.time)
                    if (parsed.priority) setValue('priority', parsed.priority)
                  }}>Apply</button>
                </div>
              )}
              <div className='popup-body grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 p-4'>
                <input type='date' className='input' {...register('dueDate')} />
                <input type='time' className='input' {...register('time')} />
                <Controller control={control} name='priority' render={({ field }) => (
                  <select className='input' {...field}>
                    <option value='low'>Low</option>
                    <option value='medium'>Medium</option>
                    <option value='high'>High</option>
                    <option value='urgent'>Urgent</option>
                  </select>
                )} />
                <Controller control={control} name='projectId' render={({ field }) => (
                  <select className='input' {...field}>
                    <option value=''>No project</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )} />
              </div>
              <div className='flex items-center justify-between gap-2 px-4 py-3 border-t bg-zinc-50 dark:bg-zinc-900'>
                <div className='text-xs text-zinc-500 hidden sm:block'>Natural language enabled</div>
                <div className='flex gap-2 ml-auto'>
                  <button type='button' className='btn btn-secondary' onClick={() => ui.set({ quick: false })}>Cancel</button>
                  <button className='btn btn-primary'>Add task</button>
                </div>
              </div>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

function CommandPalette() {
  const ui = useUI()
  const tasks = useData(s => s.tasks)
  const projects = useData(s => s.projects)
  const [q, setQ] = useState('')
  const nav = useNavigate()
  const matches = tasks.filter(t => !q || t.title.toLowerCase().includes(q.toLowerCase()) || (t.description || '').toLowerCase().includes(q.toLowerCase())).slice(0, 6)
  const projectMatches = projects.filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6)

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ui.set({ command: !ui.command }) }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); ui.set({ quick: true }) }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); ui.set({ sidebar: !ui.sidebar }) }
      if (e.key === 'Escape') { ui.set({ command: false, quick: false, filters: false }) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [ui])

  return (
    <AnimatePresence>
      {ui.command && (
        <>
          <motion.div className='popup-overlay' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => ui.set({ command: false })} />
          <motion.div
            className='popup-shell panel p-0'
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
          >
            <div className='border-b px-4 flex items-center gap-2'>
              <Search className='h-4 w-4 text-zinc-500 shrink-0' />
              <input autoFocus value={q} onChange={e => setQ(e.target.value)} className='h-12 flex-1 min-w-0 bg-transparent outline-none text-sm' placeholder='Search tasks, projects, tags…' />
              <span className='text-[10px] rounded-md bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 shrink-0'>esc</span>
            </div>
            <div className='popup-body p-2 scrollbar-thin'>
              <div className='px-2 py-1 text-[10px] uppercase tracking-wider text-zinc-500'>Actions</div>
              <button className='w-full text-left rounded-xl px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm' onClick={() => ui.set({ command: false, quick: true })}>New task</button>
              <div className='px-2 py-1 mt-2 text-[10px] uppercase tracking-wider text-zinc-500'>Tasks</div>
              {matches.length === 0 && <div className='px-3 py-2 text-xs text-zinc-500'>No matches</div>}
              {matches.map(t => (
                <button key={t.id} className='w-full text-left rounded-xl px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm flex items-center gap-2' onClick={() => ui.set({ command: false, selected: t.id, details: true })}>
                  <ListChecks className='h-4 w-4 text-zinc-500' />
                  <span className='flex-1 truncate'>{t.title}</span>
                </button>
              ))}
              <div className='px-2 py-1 mt-2 text-[10px] uppercase tracking-wider text-zinc-500'>Projects</div>
              {projectMatches.map(p => (
                <button key={p.id} className='w-full text-left rounded-xl px-3 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm flex items-center gap-2' onClick={() => { nav(`/projects/${p.id}`); ui.set({ command: false }) }}>
                  <span className='h-2 w-2 rounded-full' style={{ background: p.color }} />
                  <span className='flex-1 truncate'>{p.name}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

function FiltersPanel() {
  const ui = useUI()
  const data = useData()
  const f = data.filters
  return (
    <AnimatePresence>
      {ui.filters && (
        <>
          <motion.div className='popup-overlay' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => ui.set({ filters: false })} />
          <motion.div className='fixed right-0 top-0 bottom-0 w-[360px] max-w-[100vw] panel rounded-none z-50 p-4 overflow-y-auto' initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}>
            <div className='flex items-center mb-4'>
              <div className='text-sm font-semibold'>Filters</div>
              <button className='ml-auto btn btn-ghost' onClick={() => ui.set({ filters: false })}><X className='h-4 w-4' /></button>
            </div>
            <div className='space-y-4 text-sm'>
              <div>
                <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Favorites</div>
                <label className='flex items-center gap-2'>
                  <input type='checkbox' checked={f.favoriteOnly} onChange={e => data.setFilters({ favoriteOnly: e.target.checked })} /> Favorited only
                </label>
              </div>
              <div>
                <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Status</div>
                <div className='flex flex-wrap gap-2'>
                  {(Object.keys(statusMeta) as Status[]).map(s => (
                    <button key={s} className={cn('badge', f.statuses.includes(s) ? 'bg-zinc-200 dark:bg-zinc-700' : 'bg-black/5 dark:bg-white/5')} onClick={() => data.setFilters({ statuses: f.statuses.includes(s) ? f.statuses.filter(x => x !== s) : [...f.statuses, s] })}>
                      {statusMeta[s].label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Priority</div>
                <div className='flex flex-wrap gap-2'>
                  {(Object.keys(priorityMeta) as Priority[]).map(p => (
                    <button key={p} className={cn('badge', f.priorities.includes(p) ? 'bg-zinc-200 dark:bg-zinc-700' : 'bg-black/5 dark:bg-white/5')} onClick={() => data.setFilters({ priorities: f.priorities.includes(p) ? f.priorities.filter(x => x !== p) : [...f.priorities, p] })}>
                      {priorityMeta[p].label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Projects</div>
                <div className='flex flex-wrap gap-2'>
                  {data.projects.map(p => (
                    <button key={p.id} className={cn('badge', f.projectIds.includes(p.id) ? 'bg-zinc-200 dark:bg-zinc-700' : 'bg-black/5 dark:bg-white/5')} onClick={() => data.setFilters({ projectIds: f.projectIds.includes(p.id) ? f.projectIds.filter(x => x !== p.id) : [...f.projectIds, p.id] })}>
                      <span className='h-1.5 w-1.5 rounded-full' style={{ background: p.color }} /> {p.name}
                    </button>
                  ))}
                </div>
              </div>
              <button className='btn btn-secondary w-full justify-center' onClick={() => data.resetFilters()}>Reset filters</button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

/* ============================================================
   Task Details (full preserved)
   ============================================================ */
function TaskDetails() {
  const ui = useUI()
  const data = useData()
  const navigate = useNavigate()
  const task = data.tasks.find(t => t.id === ui.selected)
  const ctx = useContextMenu()
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [tagPickerOpen, setTagPickerOpen] = useState(false)
  if (!task) return <div className='h-full flex items-center justify-center text-sm text-zinc-500'>Select a task</div>
  const project = data.projects.find(p => p.id === task.projectId)
  const subs = subTasks(data.tasks, task.id)
  const openMenu = (e: React.MouseEvent) => {
    ctx.open(e, buildTaskMenu(task, {
      projects: data.projects, flows: data.flows, navigate,
      onRename: () => setRenaming(true),
      onCopyLink: () => { try { navigator.clipboard?.writeText(window.location.origin + '/?task=' + task.id) } catch {} },
      onOpenNewTab: () => window.open(window.location.origin + '/?task=' + task.id, '_blank'),
      onDelete: () => setConfirming(true),
    }))
  }
  return (
    <div className='h-full flex flex-col'>
      {ctx.node}
      {renaming && <NamePrompt title='Rename task' initial={task.title} label='Title' onClose={() => setRenaming(false)} onSave={(v) => data.updateTask(task.id, { title: v })} />}
      {confirming && <DeleteConfirm title='Delete task' name={task.title} onClose={() => setConfirming(false)} onConfirm={() => { data.deleteTask(task.id); ui.set({ details: false, selected: null }) }} />}
      <div className='h-14 border-b px-4 flex items-center gap-2'>
        <StatusDot status={task.status} />
        {statusBadge(task.status)}
        <TaskFlowBadge taskId={task.id} />
        <div className='ml-auto flex gap-1'>
          <button className='btn btn-ghost' onClick={openMenu}><MoreHorizontal className='h-4 w-4' /></button>
          <button className='btn btn-ghost' onClick={() => ui.set({ details: false, selected: null })}><X className='h-4 w-4' /></button>
        </div>
      </div>
      <div className='p-4 space-y-4 overflow-y-auto h-full scrollbar-thin'>
        <input className='w-full bg-transparent text-lg font-semibold outline-none' value={task.title} onChange={e => data.updateTask(task.id, { title: e.target.value })} />
        <textarea className='input h-24 py-2' placeholder='Description' value={task.description || ''} onChange={e => data.updateTask(task.id, { description: e.target.value })} />
        <div className='grid grid-cols-2 gap-3 text-sm'>
          <label className='space-y-1'>
            <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Status</div>
            <select className='input' value={task.status} onChange={e => data.updateTask(task.id, { status: e.target.value as Status })}>
              {(Object.keys(statusMeta) as Status[]).map(s => <option key={s} value={s}>{statusMeta[s].label}</option>)}
            </select>
          </label>
          <label className='space-y-1'>
            <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Priority</div>
            <select className='input' value={task.priority} onChange={e => data.updateTask(task.id, { priority: e.target.value as Priority })}>
              {(Object.keys(priorityMeta) as Priority[]).map(p => <option key={p} value={p}>{priorityMeta[p].label}</option>)}
            </select>
          </label>
          <label className='space-y-1'>
            <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Project</div>
            <select className='input' value={task.projectId || ''} onChange={e => data.updateTask(task.id, { projectId: e.target.value || undefined })}>
              <option value=''>None</option>
              {data.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className='space-y-1'>
            <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Due date</div>
            <input type='date' className='input' value={task.dueDate || ''} onChange={e => data.updateTask(task.id, { dueDate: e.target.value || undefined })} />
          </label>
          <label className='space-y-1'>
            <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Time</div>
            <input type='time' className='input' value={task.time || ''} onChange={e => data.updateTask(task.id, { time: e.target.value || undefined })} />
          </label>
          <label className='space-y-1'>
            <div className='text-[11px] uppercase tracking-wider text-zinc-500'>Estimate (min)</div>
            <input type='number' min={0} className='input' value={task.estimatedMinutes || 0} onChange={e => data.updateTask(task.id, { estimatedMinutes: +e.target.value })} />
          </label>
        </div>

        {/* Tags */}
        <div>
          <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500 flex items-center justify-between'>
            <span>Tags</span>
            <button className='text-indigo-600 text-xs' onClick={() => setTagPickerOpen(s => !s)}>+ Add tag</button>
          </div>
          <div className='flex flex-wrap gap-2'>
            {task.tags.map(tid => {
              const tg = data.tags.find(t => t.id === tid); if (!tg) return null
              return <span key={tid} className='badge bg-black/5 dark:bg-white/5 inline-flex items-center'>
                <span className='h-1.5 w-1.5 rounded-full' style={{ background: tg.color }} />
                {tg.name}
                <button className='ml-1 text-zinc-400 hover:text-rose-500' onClick={() => data.updateTask(task.id, { tags: task.tags.filter(x => x !== tid) })}>
                  <X className='h-3 w-3' />
                </button>
              </span>
            })}
            {task.tags.length === 0 && <span className='text-xs text-zinc-500'>No tags yet</span>}
          </div>
          {tagPickerOpen && (
            <div className='mt-2 panel p-2 flex flex-wrap gap-1'>
              {data.tags.filter(t => !task.tags.includes(t.id)).map(t => (
                <button key={t.id} onClick={() => { data.updateTask(task.id, { tags: [...task.tags, t.id] }); setTagPickerOpen(false) }}
                  className='inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs hover:bg-[hsl(var(--accent))]'>
                  <span className='h-1.5 w-1.5 rounded-full' style={{ background: t.color }} />
                  {t.name}
                </button>
              ))}
              {data.tags.filter(t => !task.tags.includes(t.id)).length === 0 && (
                <span className='text-xs text-zinc-500 px-1.5'>All tags added. Manage tags from the Tags page.</span>
              )}
            </div>
          )}
        </div>

        {/* Checklist */}
        <div>
          <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500 flex items-center justify-between'>
            <span>Checklist</span>
            <button className='text-indigo-600 text-xs' onClick={() => data.updateTask(task.id, { checklist: [...task.checklist, { id: 'cl' + Date.now(), text: 'New item', done: false }] })}>+ Add</button>
          </div>
          <div className='space-y-1'>
            {task.checklist.map(c => (
              <div key={c.id} className='flex items-center gap-2'>
                <input type='checkbox' checked={c.done} onChange={e => data.updateTask(task.id, { checklist: task.checklist.map(x => x.id === c.id ? { ...x, done: e.target.checked } : x) })} />
                <input className='input h-9' value={c.text} onChange={e => data.updateTask(task.id, { checklist: task.checklist.map(x => x.id === c.id ? { ...x, text: e.target.value } : x) })} />
                <button onClick={() => data.updateTask(task.id, { checklist: task.checklist.filter(x => x.id !== c.id) })}><Trash2 className='h-4 w-4 text-zinc-400' /></button>
              </div>
            ))}
            {task.checklist.length === 0 && <div className='text-xs text-zinc-500'>No checklist items yet</div>}
          </div>
        </div>

        {/* Subtasks */}
        {subs.length > 0 && (
          <div>
            <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Subtasks</div>
            <TaskList tasks={subs} showProject={false} />
          </div>
        )}

        {/* Comments */}
        <div>
          <div className='mb-2 text-[11px] uppercase tracking-wider text-zinc-500'>Comments</div>
          <div className='space-y-2'>
            {task.comments.map(c => (
              <div key={c.id} className='panel p-3 text-sm'>
                <div className='text-xs text-zinc-500'>{c.author}</div>
                <div>{c.text}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Danger zone */}
        <div className='pt-2'>
          <button className='btn btn-secondary text-rose-600' onClick={() => { data.deleteTask(task.id); ui.set({ details: false, selected: null }) }}>
            <Trash2 className='h-4 w-4' /> Delete task
          </button>
        </div>
      </div>
    </div>
  )
}

/* ============================================================
   Layout — mobile navigation + URL routing fixes
   ============================================================ */
function Layout() {
  const ui = useUI()
  const mobile = useMedia('(max-width: 768px)')
  const location = useLocation()
  const navigate = useNavigate()

  /* ---- BUG FIX: mobile "Select a task" full-screen panel hides app ----
     When viewport switches to desktop (or window resizes wide), make sure
     the mobile-only full-screen details overlay closes itself so the rest
     of the UI is visible. Also auto-close details when navigating routes
     on mobile so it never lingers across pages. */
  useEffect(() => {
    if (!mobile && ui.details && !ui.selected) ui.set({ details: false })
  }, [mobile, ui.details, ui.selected])

  useEffect(() => {
    // Close transient overlays whenever the route changes (prevents stuck
    // full-screen panel after deep-linking or back-navigation on mobile).
    ui.set({ mobileNav: false, command: false, filters: false, quick: false, details: false, selected: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  /* ---- BUG FIX: mobile Back should return to previous in-app page ----
     Push a synthetic history state when overlays open, and intercept the
     popstate so the back gesture closes them first, then navigates within
     the app rather than exiting it. */
  useEffect(() => {
    const hasOverlay = ui.mobileNav || ui.command || ui.filters || ui.quick || (mobile && ui.details)
    if (!hasOverlay) return
    window.history.pushState({ overlay: true }, '')
    const onPop = () => {
      ui.set({ mobileNav: false, command: false, filters: false, quick: false, details: false })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [ui.mobileNav, ui.command, ui.filters, ui.quick, ui.details, mobile])

  return (
    <div className='h-full flex overflow-hidden'>
      {!mobile && ui.sidebar && <div style={{ width: ui.sidebarW }} className='border-r shrink-0'><Sidebar /></div>}
      <div className='flex-1 min-w-0 flex flex-col'>
        <Topbar />
        <div className='flex-1 min-h-0'>
          <Routes>
            <Route path='/' element={<Navigate to='/today' replace />} />
            <Route path='/dashboard' element={<Dashboard />} />
            <Route path='/today' element={<TodayPage />} />
            <Route path='/upcoming' element={<UpcomingPage />} />
            <Route path='/calendar' element={<CalendarPage />} />
            <Route path='/projects' element={<ProjectsPage />} />
            <Route path='/projects/:id' element={<ProjectPage />} />
            <Route path='/all-tasks' element={<AllTasksPage />} />
            <Route path='/taskflow' element={<TaskFlowPage />} />
            <Route path='/taskflow/:id' element={<ErrorBoundary><FlowCanvasPage /></ErrorBoundary>} />
            <Route path='/favorites' element={<FavoritesPage />} />
            <Route path='/completed' element={<CompletedPage />} />
            <Route path='/archive' element={<ArchivePage />} />
            <Route path='/tags' element={<TagsPage />} />
            <Route path='/settings' element={<SettingsPage />} />
            {/* Catch-all → never show a 404; route to /today */}
            <Route path='*' element={<Navigate to='/today' replace />} />
          </Routes>
        </div>
      </div>

      {/* Desktop details panel — only render when a task is selected so it
          never appears as a stale "Select a task" placeholder. */}
      {!mobile && ui.details && ui.selected && (
        <div style={{ width: ui.detailsW }} className='border-l shrink-0'><TaskDetails /></div>
      )}

      {/* Mobile nav overlay */}
      <AnimatePresence>
        {mobile && ui.mobileNav && (
          <>
            <motion.div className='fixed inset-0 bg-black/20 z-40' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => ui.set({ mobileNav: false })} />
            <motion.div className='fixed left-0 top-0 bottom-0 w-72 max-w-[85vw] bg-[hsl(var(--background))] z-50 border-r' initial={{ x: -320 }} animate={{ x: 0 }} exit={{ x: -320 }}>
              <Sidebar />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Mobile task details — full screen, but only when a task IS selected. */}
      <AnimatePresence>
        {mobile && ui.details && ui.selected && (
          <>
            <motion.div className='fixed inset-0 bg-black/20 z-40' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => ui.set({ details: false, selected: null })} />
            <motion.div className='fixed inset-0 bg-[hsl(var(--background))] z-50' initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}>
              <TaskDetails />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <QuickAdd />
      <CommandPalette />
      <FiltersPanel />
    </div>
  )
}

export default function App() {
  useBootstrap()
  const booted = useData(s => s.booted)
  if (!booted) return <div className='h-full flex items-center justify-center text-sm text-zinc-500'>Loading…</div>
  return <ErrorBoundary><Layout /></ErrorBoundary>
}
