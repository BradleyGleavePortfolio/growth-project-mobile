/**
 * S-MWB — the coach "Programs" tab (EXPO_PUBLIC_FF_MWB_PROGRAMS): master
 * program library, week x day editor, saved workouts, bulk assign, add to
 * package and history. The existing CoachWorkoutBuilder is registered here so
 * a program day opens the same builder (with autosave when that flag is on).
 */
import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import ProgramsLibraryScreen from "../screens/coach/programs/ProgramsLibraryScreen";
import ProgramEditorScreen from "../screens/coach/programs/ProgramEditorScreen";
import ProgramFormScreen from "../screens/coach/programs/ProgramFormScreen";
import ProgramDayPickerScreen from "../screens/coach/programs/ProgramDayPickerScreen";
import ProgramAssignScreen from "../screens/coach/programs/ProgramAssignScreen";
import ProgramPackagesScreen from "../screens/coach/programs/ProgramPackagesScreen";
import ProgramHistoryScreen from "../screens/coach/programs/ProgramHistoryScreen";
import CoachWorkoutBuilderScreen from "../screens/coach/CoachWorkoutBuilderScreen";
import SupportInboxScreen from "../screens/support/SupportInboxScreen";
import CoachMealTemplatesScreen from "../screens/coach/CoachMealTemplatesScreen";
import DayPlanBuilderScreen from "../screens/coach/meals/DayPlanBuilderScreen";
import MealPickerScreen from "../screens/coach/meals/MealPickerScreen";
import MealOptionsPickerScreen from "../screens/coach/meals/MealOptionsPickerScreen";
import MealFoodsScreen from "../screens/coach/meals/MealFoodsScreen";
import MealRecipePickerScreen from "../screens/coach/meals/MealRecipePickerScreen";
import MealPlanAssignScreen from "../screens/coach/meals/MealPlanAssignScreen";
import { featureFlags } from "../config/featureFlags";
import type { ProgramsStackParamList } from "../screens/coach/programs/types";
import { mast } from "../screens/client/workouts/workoutStyleC";
import { forestBar, forestBarLayout } from "./forestBar";
import { colors, voiceFaces } from "../theme/tokens";

const Stack = createNativeStackNavigator<ProgramsStackParamList>();

export default function ProgramsStackNavigator() {
  return (
    // Item 8 (NP_A): the native header titles are Inter 600 17, like the page.
    <Stack.Navigator
      screenOptions={{
        headerTitleStyle: { fontFamily: voiceFaces.semibold, fontSize: 17 },
        // An iPhone writes the name of the page below beside its arrow, and the list has no title: it read "ProgramsLibrary".
        headerBackTitle: "Back",
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bone },
        headerTintColor: colors.ink,
      }}
    >
      <Stack.Screen
        name="ProgramsLibrary"
        component={ProgramsLibraryScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ProgramEditor"
        component={ProgramEditorScreen}
        options={{ title: "Program", ...forestBar }}
        layout={forestBarLayout}
      />
      <Stack.Screen
        name="ProgramForm"
        component={ProgramFormScreen}
        options={{ title: "New program", ...forestBar }}
        layout={forestBarLayout}
      />
      <Stack.Screen
        name="ProgramDayPicker"
        component={ProgramDayPickerScreen}
        options={{ title: "Fill day" }}
      />
      <Stack.Screen
        name="ProgramAssign"
        component={ProgramAssignScreen}
        // STYLE-LOGGING-M: the screen starts on K3 C_assign's forest masthead, so its bar takes the masthead's
        // ground and ink with no rule (LO-927 B1). Title and back label as before.
        options={{
          title: "Assign program",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: mast.ground },
          headerTintColor: mast.ink,
        }}
      />
      <Stack.Screen
        name="ProgramPackages"
        component={ProgramPackagesScreen}
        options={{ title: "Add to package" }}
      />
      <Stack.Screen
        name="ProgramHistory"
        component={ProgramHistoryScreen}
        options={{ title: "History and clients" }}
      />
      <Stack.Screen
        name="CoachWorkoutBuilder"
        component={CoachWorkoutBuilderScreen}
        // A page for each workout: Settings, "Workout builder" does not turn a saved one that is open here into a new one.
        getId={({ params }) => params?.planId ?? "new"}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SupportInbox"
        component={SupportInboxScreen}
        options={{ headerShown: false }}
      />
      {featureFlags.mealPlansV2 && (
        <Stack.Group screenOptions={{ headerShown: false }}>
          <Stack.Screen name="MealEditor" component={CoachMealTemplatesScreen} />
          <Stack.Screen name="DayPlanBuilder" component={DayPlanBuilderScreen} />
          <Stack.Screen name="MealPicker" component={MealPickerScreen} />
          <Stack.Screen name="MealOptionsPicker" component={MealOptionsPickerScreen} />
          <Stack.Screen name="MealFoods" component={MealFoodsScreen} />
          <Stack.Screen name="MealRecipePicker" component={MealRecipePickerScreen} />
          <Stack.Screen name="MealPlanAssign" component={MealPlanAssignScreen} />
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
}
