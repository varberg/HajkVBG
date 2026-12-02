import { memo } from "react";
import type { ReactNode } from "react";

import { Alert, Box, Link, Stack, Typography } from "@mui/material";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { customComponentsForReactMarkdown } from "../../utils/customComponentsForReactMarkdown";

import { UI_STRINGS } from "./constants";
import DownloadMenu from "./DownloadMenu";
import FeatureResultList from "./FeatureResultList";
import LayerResultList from "./LayerResultList";
import type { ChatMessageItemProps } from "./types";

// An answer can repeat text from layer metadata, which anyone with access to the
// config can write. So it can't load images or link to anything but web pages.
const DISALLOWED_ELEMENTS = ["img"];
const onlyWebLinks = (url: string) => (/^https?:\/\//i.test(url) ? url : null);

const markdownComponents = {
  ...customComponentsForReactMarkdown,
  a: ({ href, children }: { href?: string; children?: ReactNode }) =>
    href ? (
      <Link href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </Link>
    ) : (
      children
    ),
} as Components;

function ChatMessageItem({
  message,
  layerControl,
  modules,
  onGoToPlace,
  onDownload,
  onFocusFeature,
}: ChatMessageItemProps) {
  if (message.role === "user") {
    return (
      <Stack
        sx={{ alignSelf: "flex-end", alignItems: "flex-end", maxWidth: "85%" }}
      >
        <Box
          sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: "action.selected" }}
        >
          <Typography
            variant="body2"
            sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
          >
            {message.text}
          </Typography>
        </Box>
        {message.drawnShared > 0 && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ mt: 0.25 }}
          >
            {UI_STRINGS.drawnShared(message.drawnShared)}
          </Typography>
        )}
        {message.personalNumberMasked && (
          <Typography
            variant="caption"
            color="error"
            sx={{ mt: 0.25, textAlign: "right" }}
          >
            {UI_STRINGS.personalNumberMasked}
          </Typography>
        )}
      </Stack>
    );
  }

  const download = message.download !== null && (
    <DownloadMenu
      gpx={message.download.gpx}
      onDownload={(format) => onDownload(message.id, format)}
    />
  );

  return (
    <Stack spacing={1} sx={{ overflowWrap: "anywhere" }}>
      {message.notices.map((notice) => (
        <Alert key={notice} severity="info">
          {notice}
        </Alert>
      ))}
      {message.text !== "" && (
        // The Stack spaces what follows, not the last paragraph's margin
        // A table breaks between words only, and scrolls sideways when too
        // wide, as "anywhere" would shrink its columns to one character each
        <Box
          sx={{
            "& > :last-child": { mb: 0 },
            "& th, & td": { overflowWrap: "normal" },
          }}
        >
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={markdownComponents}
            disallowedElements={DISALLOWED_ELEMENTS}
            urlTransform={onlyWebLinks}
            skipHtml
          >
            {message.text}
          </ReactMarkdown>
        </Box>
      )}
      {[...modules].map(([id, instance]) => {
        const { AnswerCards } = instance;
        const data = message.modules[id];
        return AnswerCards === undefined || data === undefined ? null : (
          <AnswerCards key={id} data={data} instance={instance} />
        );
      })}
      {message.features.length > 0 ? (
        <FeatureResultList
          sets={message.features}
          onFocus={(feature) => onFocusFeature(message.id, feature)}
          action={download}
        />
      ) : (
        // On the right, as next to the feature list
        download && (
          <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
            {download}
          </Box>
        )
      )}
      {message.layers.length > 0 && (
        <LayerResultList
          items={message.layers}
          layerControl={layerControl}
          onGoToPlace={onGoToPlace}
        />
      )}
      {message.stopped && (
        <Typography variant="caption" color="text.secondary">
          {UI_STRINGS.stopped}
        </Typography>
      )}
      {message.error !== null && (
        <Alert severity="error">{message.error}</Alert>
      )}
    </Stack>
  );
}

// Finished messages keep their identity, so only the running answer re-renders
export default memo(ChatMessageItem);
