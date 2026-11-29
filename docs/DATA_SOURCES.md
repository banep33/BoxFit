# Data sources and assumptions

The sample audit dataset and most of the product catalog are built from real data, so the statistics shown in the demo reflect real order behaviour.

## Real data: Olist Brazilian E-Commerce Public Dataset

- **Source:** Olist, "Brazilian E-Commerce Public Dataset by Olist", Kaggle, https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce. About 100,000 orders placed at marketplaces in Brazil between 2016 and 2018, with 112,650 order lines.
- **Licence:** CC BY-NC-SA 4.0 (attribution, non-commercial, share-alike). The data is used here for a non-commercial demonstration and keeps its attribution.
- **What is taken from it:** real order composition (which products were bought together and how many units) and real product dimensions and weights (`product_length_cm`, `product_height_cm`, `product_width_cm`, `product_weight_g`).
- **Real order profile preserved in the sample:** 91% single-unit orders, 1.13 units per order on average (the full dataset has 90% single-item orders). Orders are drawn with a fixed seed, so the sample is reproducible.
- **Sample size:** 300 orders for the built-in audit dataset, plus a disjoint draw of 200 real orders for the upload demo (`docs/demo/real-orders-upload-sample.csv`). The 484 distinct products in both draws are in the catalog (`server/src/realData.ts`, generated).
- **Upload demo file:** `docs/demo/real-orders-upload-sample.csv` (200 orders, 89.5% single-unit) uses `order_id,sku,quantity` and catalog SKUs, so it can be uploaded on the Fleet audit page as is.

### How the sample is built

`server/scripts/build-real-data.mjs` reads the Olist CSV files and
1. drops products with missing dimensions or weight,
2. drops any order containing an item that does not fit the largest carton in the fleet (60 × 45 × 36 cm, 35 kg), such as furniture or pallet freight, together with orders above 28 kg or 8 units,
3. draws 300 (audit dataset) and a further 200 (upload demo file) of the remaining orders with a seeded shuffle,
4. writes the products and orders to `server/src/realData.ts`.

Regenerate with `node scripts/build-real-data.mjs <folder with the Olist CSVs> 300 200`.

## Assumptions (not in the dataset)

- **Fragility and upright flags** are not recorded by Olist. Categories assumed fragile: perfumery, art, musical instruments, small appliances, telephony and audio. Drinks and food categories are assumed upright-only.
- **Product names** are generic ("Perfumery item 1E9E"), because the dataset anonymises products. SKUs use the first eight characters of the Olist product hash (`OL-1E9E8EF0`).
- **Carton fleet, carrier tariffs and costs are illustrative.** Carton sizes follow common stock RSC steps, tariff tiers use a DIM divisor of 5000 or 6000 as typical for parcel carriers, and prices are not taken from a specific carrier's published rate card.
- **The "manual baseline"** in the comparison is a modelled heuristic (a picker choosing the next carton size up), not a measurement from a real warehouse.
- **Cost of a lost parcel on the phone demo** uses the same illustrative prices.

## Hand-made demo products

Products such as the yoga kit, USB-C hub and whey protein are hand-made demo items used by the presets and the four phone scenarios (`/testphone`). Their dimensions are plausible consumer-goods sizes but are not from a dataset.
