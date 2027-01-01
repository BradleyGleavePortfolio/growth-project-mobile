/**
 * SHOP-V1-M: Recipes and Shopping, two tabs of one page. The route names stay: `Recipes` opens on the first, `GroceryList` on the
 * second, and Back leaves both. A server without the one list (grocery/oneList.ts) has no tabs here: the library and the grocery
 * list are the two pages they were.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { HapticService } from '../../ui/haptics/haptics.service';
import GroceryListScreen, { ListSwitch } from './GroceryListScreen';
import OneListScreen from './OneListScreen';
import RecipesScreen from './RecipesScreen';
import { GROCERY_KEY, useNeeded } from './grocery/changes';
import { useOneList } from './grocery/oneList';
import { shopLines } from './grocery/shopPage';

type Tab = 'recipes' | 'shopping';

function ShopTabs({ first }: { first: Tab }) {
  const client = useQueryClient();
  const { list, query } = useOneList();
  const needed = useNeeded(client);
  const [tab, setTab] = useState(first);
  // The other tab keeps its search and its place once it was opened.
  const [opened, setOpened] = useState<readonly Tab[]>([first]);
  const go = (to: Tab) => {
    if (to === tab) return;
    void HapticService.selection(); // docs/HAPTICS.md: a tab switch is a selection tick
    setOpened((was) => [...new Set([...was, to])]);
    setTab(to);
  };
  const tabs = list ? <ListSwitch tabs={[{ id: 'recipes', tab: 'Recipes' }, { id: 'shopping', tab: 'Shopping', left: shopLines(list, needed).left }]} chosen={tab} onChoose={go} /> : undefined;
  // Nobody knows yet whether this server has the one list and there is no signal: what this phone kept of the two old ones stands.
  const before = list === null || (list === undefined && query.isError && client.getQueryData(GROCERY_KEY) !== undefined);
  const pages: Record<Tab, () => React.ReactElement> = {
    recipes: () => <RecipesScreen tabs={tabs} />,
    shopping: () => (before ? <GroceryListScreen /> : <OneListScreen list={list ?? undefined} read={query} tabs={tabs} shown={tab === 'shopping'} onRecipes={() => go('recipes')} />),
  };
  return <View style={s.fill}>{opened.map((one) => <View key={one} style={one === tab ? s.fill : s.away}>{pages[one]()}</View>)}</View>;
}

export const RecipesPage = () => <ShopTabs first="recipes" />;
export const ShoppingPage = () => <ShopTabs first="shopping" />;

const s = StyleSheet.create({ fill: { flex: 1 }, away: { display: 'none' } });
