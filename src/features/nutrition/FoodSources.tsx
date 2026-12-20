import { useState } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Typography } from '@mui/material'

const CC_BY = 'https://creativecommons.org/licenses/by/4.0/'

// The credit each licence asks for. Keep in step with my_data_sets/regional/SOURCES.md.
const SOURCES = [
  { name: 'USDA Food and Nutrient Database for Dietary Studies 2021-2023', url: 'https://fdc.nal.usda.gov', licence: 'Public domain' },
  {
    name: 'UK Composition of Foods Integrated Dataset 2021. Contains public sector information licensed under the Open Government Licence v3.0',
    url: 'https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid',
    licence: 'OGL v3.0',
    licenceUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  },
  { name: 'Apekey et al. (2019), African and Caribbean foods in the UK, Foods 8(10), 500', url: 'https://doi.org/10.3390/foods8100500', licence: 'CC BY 4.0', licenceUrl: CC_BY },
  { name: 'Plantain dishes of Côte d’Ivoire, Foods 2017, 6, 83', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5615295/', licence: 'CC BY 4.0', licenceUrl: CC_BY },
  { name: 'Nutrient content of some Cameroonian traditional dishes', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5011377/', licence: 'CC BY 4.0', licenceUrl: CC_BY },
  { name: 'Traditional dishes from five Saudi regions', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12641437/', licence: 'CC BY 4.0', licenceUrl: CC_BY },
  { name: 'ANSES-Ciqual 2020 food composition table (France)', url: 'https://ciqual.anses.fr', licence: 'Open Licence' },
  { name: 'Bundeslebensmittelschlüssel 4.0, Max Rubner-Institut (Germany)', url: 'https://blsdb.de', licence: 'CC BY 4.0', licenceUrl: CC_BY },
  { name: 'AUSNUT 2023, Food Standards Australia New Zealand', url: 'https://www.foodstandards.gov.au', licence: 'CC BY 4.0', licenceUrl: CC_BY },
  {
    name: 'Indian Food Nutrition & Calories Dataset, shadab80k',
    url: 'https://www.kaggle.com/datasets/shadab80k/indian-food-nutrition-and-calories-dataset',
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
]

/** Where the food numbers come from, with the credit their licences require. */
export function FoodSources() {
  const [open, setOpen] = useState(false)
  return (
    <Box sx={{ mt: 4, textAlign: 'center' }}>
      <Link component="button" type="button" variant="caption" color="text.secondary" onClick={() => setOpen(true)}>
        Where our food numbers come from
      </Link>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Food data sources</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Values are averages, adapted to a portion and rounded. Your own recipe will differ.
          </Typography>
          {SOURCES.map((source) => (
            <Typography key={source.url} variant="body2" sx={{ mt: 1.5 }}>
              <Link href={source.url} target="_blank" rel="noreferrer">
                {source.name}
              </Link>
              {' · '}
              {source.licenceUrl ? (
                <Link href={source.licenceUrl} target="_blank" rel="noreferrer" color="text.secondary">
                  {source.licence}
                </Link>
              ) : (
                source.licence
              )}
            </Typography>
          ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
