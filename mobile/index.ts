import 'expo-router/entry';

import { defineReminderRefreshTask } from './src/core/background/reminder-refresh-task';

// A background run starts the JavaScript bundle without the React tree, so the task is defined here.
defineReminderRefreshTask();
