import { NativeSelect } from "@/components/ui/select";
import type { Recipe } from "@/lib/recipes/types";

type Props = { id: string; recipes: Recipe[]; value: string; onChange: (recipe: Recipe) => void };

export function RecipeSelect({ id, recipes, value, onChange }: Props) {
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(recipes.find((r) => r.id === e.target.value)!)}>
      {recipes.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </NativeSelect>
  );
}
