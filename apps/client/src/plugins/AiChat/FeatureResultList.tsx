import { useId, useState } from "react";

import {
  Box,
  Button,
  Collapse,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  ListSubheader,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { getUid } from "ol/util";

import { UI_STRINGS } from "./constants";
import type { ShownFeature } from "./featureLayer";
import type {
  FeatureGroupProps,
  FeatureResultListProps,
  FeatureRowProps,
} from "./types";

function FeatureRow({ feature, caption, onFocus }: FeatureRowProps) {
  const noGeometry = feature.getGeometry() === undefined;
  // A ListItemButton is a div, and a list may only hold list items
  return (
    <ListItem disablePadding>
      <ListItemButton
        dense
        disabled={noGeometry}
        onClick={() => onFocus(feature)}
        sx={{ py: 0, px: 1, minHeight: 0 }}
      >
        <ListItemText
          // The display fields can all be empty
          primary={(feature as ShownFeature).featureTitle || caption}
          secondary={noGeometry ? UI_STRINGS.noGeometry : undefined}
          sx={{ my: 0.25 }}
          slotProps={{
            primary: { variant: "body2", sx: { lineHeight: 1.4 } },
            secondary: { variant: "caption" },
          }}
        />
      </ListItemButton>
    </ListItem>
  );
}

function FeatureGroup({ set, withCaption, onFocus }: FeatureGroupProps) {
  return (
    <>
      {withCaption && (
        <ListSubheader
          disableSticky
          sx={{
            px: 1,
            pt: 0.5,
            lineHeight: 1.6,
            fontSize: "0.75rem",
            bgcolor: "transparent",
          }}
        >
          {`${set.source.caption} (${set.features.length})`}
        </ListSubheader>
      )}
      {set.features.map((feature) => (
        <FeatureRow
          key={getUid(feature)}
          feature={feature}
          caption={set.source.caption}
          onFocus={onFocus}
        />
      ))}
    </>
  );
}

/**
 * @summary The features that the answer showed on the map, collapsed at first.
 * Clicking one zooms to it and opens its info, see FeatureLayer.focus.
 * @description The toggle shares its row with `action`, the download menu, so
 * the end of an answer takes one row.
 */
function FeatureResultList({ sets, onFocus, action }: FeatureResultListProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const count = sets.reduce((sum, set) => sum + set.features.length, 0);

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Button
          size="small"
          onClick={() => setOpen(!open)}
          endIcon={
            open ? (
              <ExpandLessIcon fontSize="small" />
            ) : (
              <ExpandMoreIcon fontSize="small" />
            )
          }
          aria-expanded={open}
          // The list is only on the page while open
          aria-controls={open ? listId : undefined}
          sx={{
            px: 0.5,
            py: 0,
            minWidth: 0,
            fontSize: "0.75rem",
            textTransform: "none",
            "& .MuiButton-endIcon": { ml: 0.25 },
          }}
        >
          {UI_STRINGS.featureCount(count)}
        </Button>
        {action}
      </Box>
      <Collapse in={open} unmountOnExit>
        <List
          id={listId}
          dense
          disablePadding
          aria-label={UI_STRINGS.featureList}
          // Up to 250 features, so a long list scrolls on its own.
          // Every other row gets a second layer of the list's tint, which
          // follows the theme. "of" skips the group headings, also <li>s.
          // That stripe is the default hover tint, so hover uses the primary
          // color instead, to tell the two apart.
          sx={(theme) => ({
            py: 0.5,
            borderRadius: 1,
            bgcolor: "action.hover",
            maxHeight: 240,
            overflowY: "auto",
            "& > :nth-child(even of .MuiListItem-root)": {
              bgcolor: "action.hover",
            },
            "& .MuiListItemButton-root:hover": {
              bgcolor: alpha(theme.palette.primary.main, 0.12),
            },
          })}
        >
          {sets.map((set) => (
            <FeatureGroup
              key={set.source.id}
              set={set}
              withCaption={sets.length > 1}
              onFocus={onFocus}
            />
          ))}
        </List>
      </Collapse>
    </Box>
  );
}

export default FeatureResultList;
