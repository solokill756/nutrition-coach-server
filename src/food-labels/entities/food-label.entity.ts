import { Column, Entity, PrimaryColumn } from "typeorm";
import type { SavedKind, SavedLabel } from "../types";

/** The scanned label of a `Food` row. FoodLabelSchemaService owns the table, so synchronize skips it. */
@Entity({ name: "FoodLabel", synchronize: false })
export class FoodLabelEntity {
  @PrimaryColumn({ type: "bigint", name: "FoodId" })
  foodId!: number;

  @Column({ type: "text", name: "Barcode", nullable: true })
  barcode!: string | null;

  @Column({ type: "text", name: "Source" })
  source!: "ai" | "manual";

  @Column({ type: "jsonb", name: "Label" })
  label!: SavedLabel;

  /** What the food is in a meal. Null and the role "none" are not suggested. Apart from the label, which is replaced as a whole. */
  @Column({ type: "jsonb", name: "Kind", nullable: true })
  kind!: SavedKind | null;

  @Column({ type: "timestamp with time zone", name: "ScannedAt", default: () => "now()" })
  scannedAt!: Date;
}
