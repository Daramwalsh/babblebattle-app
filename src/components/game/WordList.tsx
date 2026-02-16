import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface Word {
  id: string;
  word: string;
  is_solved: boolean;
  solved_by_user_id: string | null;
  points: number;
}

interface WordListProps {
  words: Word[];
  profiles: Record<string, { display_name: string }>;
}

export const WordList = ({ words, profiles }: WordListProps) => {
  return (
    <div className="space-y-2">
      <h3 className="text-lg font-semibold mb-3">Words to Find</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {words.map((word) => (
          <div
            key={word.id}
            className={cn(
              "flex items-center justify-between p-3 rounded-lg border-2",
              word.is_solved
                ? "bg-primary/10 border-primary"
                : "bg-muted border-border"
            )}
          >
            <div className="flex items-center gap-2">
              {word.is_solved && (
                <Check className="h-4 w-4 text-primary" />
              )}
              <span
                className={cn(
                  "font-medium",
                  word.is_solved && "line-through text-muted-foreground"
                )}
              >
                {word.word}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{word.points}pts</span>
              {word.is_solved && word.solved_by_user_id && (
                <span className="text-xs text-primary">
                  by {profiles[word.solved_by_user_id]?.display_name || "Unknown"}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
