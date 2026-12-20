# Regional food data: sources and licences

These files feed `scripts/generate-regional-food-seed-data.mjs`, which writes
`convex/foodSeedRegional.ts` and `convex/foodSeedIndian.ts`. Regenerate rather
than hand-edit those.

| File | Source | Licence | Units |
|---|---|---|---|
| `sheffield_african_caribbean_foods.csv` | Apekey, T.A., Copeman, J., Kime, N.H. et al. (2019) "Nutrient composition of popularly consumed African and Caribbean foods in the UK", *Foods* 8(10), 500. https://doi.org/10.3390/foods8100500 | CC BY 4.0 | per 100 g edible portion |
| `egyptian_middle_eastern_food_nutrition.csv` | Kaggle, mohamedmagdyhekal/egyptian-and-middle-eastern-food-nutrition-dataset | CC0 1.0 | per serving |
| `indonesian_food_nutrition.csv` | Kaggle, anasfikrihanif/indonesian-food-and-drink-nutrition-dataset | CC0 1.0 | per 100 g |
| `indian_food_nutrition_calories.csv` | Kaggle, shadab80k/indian-food-nutrition-and-calories-dataset | **CC BY-SA 4.0** | per 100 g |
| `usda_fndds.csv` | USDA FNDDS 2021-2023, https://fdc.nal.usda.gov/download-datasets | Public domain (CC0) | per 100 g, plus a portion |
| `open_tables_selection.csv` | Mixed: see its `source` column and below | All permit commercial use with credit | per 100 g, plus a portion |

Sources in `open_tables_selection.csv`:

- **UK CoFID 2021**, Public Health England, https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid (Open Government Licence v3.0).
- **German BLS 4.0**, Max Rubner-Institut, https://blsdb.de (CC BY 4.0).
- **AUSNUT 2023**, Food Standards Australia New Zealand (CC BY 4.0).
- **ANSES-Ciqual 2020**, https://ciqual.anses.fr (Licence Ouverte / Open Licence, per ANSES; the Kaggle copy's "CC BY 4.0" is the uploader's label). Names translated from French.
- **PMC5615295**: plantain dishes of Cote d'Ivoire, *Foods* 2017, 6, 83 (CC BY 4.0). Published on a dry-matter basis; converted to fresh weight with the paper's own dry matter (roasted plantain 44.5%). Portions are the paper's serving sizes.
- **PMC5011377**: four Cameroonian dishes (CC BY 4.0).
- **PMC12641437**: Saudi dishes (CC BY 4.0). Eleven of 25 were dropped because their protein, carbs, fat and water don't add up to roughly 100 g.

## Notes

- **Sheffield**: transcribed from Tables 3–8 of the paper (protein, available
  carbohydrate, fat, AOAC fibre, kcal). The PDF's table layout misaligns the
  energy column, so each row was matched by checking that its kcal agrees with
  4/4/9 from its own macros (all 33 within ~5%). Jollof rice uses the printed
  protein (1.6 g), which is what its energy agrees with, not 6.25 × the printed
  nitrogen. "__" (not analysed) and "<0.1" are recorded as 0.
- **Indian (CC BY-SA 4.0)**: kept in its own generated file,
  `convex/foodSeedIndian.ts`, which carries the attribution and stays under
  CC BY-SA 4.0 as the licence requires.
- **Rejected**: Kaggle "10k South Asian Recipes" (synthetic: most rows' calories
  disagree with their macros by >25%), "Global Cuisine Meals with Diet Labels"
  (same problem), a Thai dataset (licence unknown), the two "Nigerian Foods"
  datasets (no nutrient values), and the FAO/INFOODS West African Food
  Composition Table 2019 (CC BY-NC-SA 3.0 IGO, non-commercial only).
- **USDA**: baby food, formula and entries that don't say what they are were
  dropped, and so was "Falafel" (514 kcal/100 g, against 183-333 elsewhere). The
  portion is the household measure closest to the amount USDA assumes when
  someone doesn't say how much they ate.
- **Waiting on a decision**: Singapore's SG FoodID (hawker food: laksa, nasi lemak,
  chicken rice). Commercial use is allowed, but its terms make the user indemnify
  Singapore's Health Promotion Board. The Kaggle copy's "CC0" label is wrong.
- **Known gaps**: East African (ugali, sukuma wiki, doro wat) and Southern African
  (pap, bobotie) dishes, suya, moi moi, akara, waakye, banku, nasi
  lemak, sinigang and lumpia. No openly licensed source used so far has them.
