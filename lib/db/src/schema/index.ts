import { pgTable, text, integer, boolean, jsonb, timestamp, real } from "drizzle-orm/pg-core";

export interface LangMap { tr: string; en: string; or: string; am: string; }

export const menuItemsTable = pgTable("menu_items", {
  id: text("id").primaryKey(),
  name: jsonb("name").$type<LangMap>().notNull(),
  description: jsonb("description").$type<LangMap>().notNull(),
  price: real("price").notNull(),
  category: text("category").notNull(),
  image: text("image").notNull().default(""),
  hidden: boolean("hidden").notNull().default(false),
});

export const categoriesTable = pgTable("categories", {
  id: text("id").primaryKey(),
  name: jsonb("name").$type<LangMap>().notNull(),
  order: integer("order").notNull().default(0),
});

export const tablesTable = pgTable("tables", {
  id: text("id").primaryKey(),
  number: integer("number").notNull(),
  location: text("location").notNull().default("İç Salon"),
  status: text("status").notNull().default("available"),
});

export const waiterCallsTable = pgTable("waiter_calls", {
  tableId: text("table_id").primaryKey(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  count: integer("count").notNull().default(1),
});

export const settingsTable = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value"),
});

export type MenuItem = typeof menuItemsTable.$inferSelect;
export type InsertMenuItem = typeof menuItemsTable.$inferInsert;
export type Category = typeof categoriesTable.$inferSelect;
export type Table = typeof tablesTable.$inferSelect;
export type WaiterCall = typeof waiterCallsTable.$inferSelect;
