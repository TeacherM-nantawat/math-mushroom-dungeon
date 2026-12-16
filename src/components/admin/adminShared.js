import { runActionWithFeedback } from '../../lib/uiHelpers.js';

export const fmt = (n) => Number(n || 0).toLocaleString('en-US');

export const BASE_CLASSES = ['ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6', 'อื่น ๆ'];

export const getMergedClasses = (students) => {
  const extra = [...new Set((students || []).map((s) => s.class_name).filter((c) => c && !BASE_CLASSES.includes(c)))].sort();
  return [...BASE_CLASSES, ...extra];
};

export const runAdminCall = (fn, reloadAdmin) => runActionWithFeedback(fn, reloadAdmin);