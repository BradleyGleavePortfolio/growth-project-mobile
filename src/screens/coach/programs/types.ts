/** S-MWB — route params for the coach Programs stack. */
import type { MealTemplateItem } from "../../../api/mealTemplatesApi";
import type { PlanPlace } from "../meals/planSlots";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";

export type ProgramsStackParamList = {
  ProgramsLibrary: undefined;
  ProgramForm: { programId?: string } | undefined;
  ProgramEditor: { programId: string };
  ProgramDayPicker: {
    programId: string;
    week: number;
    day: number;
    mode: "saved" | "copy";
  };
  /** SEVERAL-GIVE-M: `clientIds`, here and at MealPlanAssign: for the clients picked on the client list. */
  ProgramAssign: { programId: string; clientIds?: string[] };
  ProgramPackages: { programId: string };
  ProgramHistory: { programId: string };
  CoachWorkoutBuilder: { planId?: string; openAi?: boolean } | undefined;
  SupportInbox: undefined;
  /** MEAL-FOODS-PLAN-M: `from` is the place in a day plan it was opened from; a new meal, and a change for that plan alone, goes there. */
  MealEditor: { mealId?: string; from?: { planId: string } & PlanPlace; picked?: { options?: string[]; recipeId?: string | null; foods?: MealTemplateItem[]; swap?: number; at: number } } | undefined;
  DayPlanBuilder: { planId?: string; assigned?: string } | undefined;
  MealPicker: { planId: string; index?: number };
  MealOptionsPicker: { mealId?: string; mealName: string; chosen: string[] };
  /** MEAL-FOODS-M: `foods` are those the meal has now, `swap` the place of the one to be swapped; what was added comes back in `picked`. No name: none was typed. */
  MealFoods: { mealName?: string; foods: MealTemplateItem[]; swap?: number; planId?: string };
  MealRecipePicker: { mealId?: string; mealName: string; recipeId: string | null };
  MealPlanAssign: { planId: string; clientIds?: string[] };
};

export type ProgramsNav = NativeStackNavigationProp<ProgramsStackParamList>;
export type ProgramsScreenProps<K extends keyof ProgramsStackParamList> =
  NativeStackScreenProps<ProgramsStackParamList, K>;
