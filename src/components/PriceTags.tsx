import { Badge, Flex } from "@/components/admin/ui";
import { useTheme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { currencyForDisplay } from "@/lib/currency";
import {
  parseServerTags,
  SERVER_TAG_TONE,
  type ServerTagColor,
} from "@/lib/tagColors";
import { remainingExpiryDays } from "@/utils/billing";
import { formatExpiryLocalDisplay } from "@/lib/expiryDateTime";

const PriceTags = ({
  price = 0,
  billing_cycle = 30,
  currency = "￥",
  expired_at,
  expiry_timezone,
  tags = "",
  ip4 = "",
  ip6 = "",
  className,
  ...props
}: {
  expired_at?: string | number | null;
  expiry_timezone?: string | null;
  price?: number;
  billing_cycle?: number;
  currency?: string;
  tags?: string;
  ip4?: any;
  ip6?: any;
} & React.ComponentProps<typeof Flex>) => {
  const [t] = useTranslation();

  if (price == 0) {
    return (
      <Flex gap="1" {...props} wrap="wrap" className={className}>
        <CustomTags tags={tags} />
      </Flex>
    );
  }

  const expirationDays = remainingExpiryDays(expired_at);
  const isFree = price == -1;
  const displayPrice = Number.isInteger(price)
    ? String(price)
    : price.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  const cycleLabel = (() => {
    if (billing_cycle >= 27 && billing_cycle <= 32) {
      return t("common.monthly");
    } else if (billing_cycle >= 87 && billing_cycle <= 95) {
      return t("common.quarterly");
    } else if (billing_cycle >= 175 && billing_cycle <= 185) {
      return t("common.semi_annual");
    } else if (billing_cycle >= 360 && billing_cycle <= 370) {
      return t("common.annual");
    } else if (billing_cycle >= 720 && billing_cycle <= 750) {
      return t("common.biennial");
    } else if (billing_cycle >= 1080 && billing_cycle <= 1150) {
      return t("common.triennial");
    } else if (billing_cycle >= 1800 && billing_cycle <= 1850) {
      return t("common.quinquennial");
    } else if (billing_cycle == -1) {
      return t("common.once");
    }
    return `${billing_cycle} ${t("nodeCard.time_day")}`;
  })();
  const priceLabel = isFree
    ? t("common.free")
    : `${currencyForDisplay(currency)}${displayPrice}/${cycleLabel}`;

  return (
    <Flex gap="1" wrap="wrap" {...props} className={className}>
      {ip4 && (
        <Badge size="1" variant="soft" className="text-sm" color="green">
          <label className="flex justify-center items-center gap-1 text-xs">
            <div className="border-2 rounded-4xl border-green-500"></div>
            V4
          </label>
        </Badge>
      )}

      {ip6 && (
        <Badge size="1" variant="soft" className="text-sm" color="green">
          <label className="flex justify-center items-center gap-1 text-xs">
            <div className="border-2 rounded-4xl border-green-500"></div>
            V6
          </label>
        </Badge>
      )}

      <Badge color="blue" size="1" variant="soft" className="text-sm">
        <label className="text-xs">{priceLabel}</label>
      </Badge>
      <Badge
        color={(() => {
          if (expirationDays === null) {
            return "green";
          } else if (expirationDays <= 7) {
            return "red";
          } else if (expirationDays <= 15) {
            return "orange";
          } else {
            return "green";
          }
        })()}
        size="1"
        variant="soft"
        className="text-sm"
      >
        <label
          className="text-xs"
          title={
            expirationDays === null
              ? undefined
              : formatExpiryLocalDisplay(expired_at, expiry_timezone) || undefined
          }
        >
          {(() => {
            if (expirationDays === null) {
              return t("common.long_term");
            } else if (expirationDays <= 0) {
              return t("common.expired");
            } else {
              return t("common.expired_in", {
                days: expirationDays,
              });
            }
          })()}
        </label>
      </Badge>
      <CustomTags tags={tags} />
    </Flex>
  );
};

const TagBadge = ({
  color,
  children,
}: {
  color: ServerTagColor;
  children: ReactNode;
}) => {
  const dark = useTheme().palette.mode === "dark";
  const tone = SERVER_TAG_TONE[color];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        height: 24,
        borderRadius: 6,
        padding: "0 7px",
        fontSize: 12,
        fontWeight: 600,
        lineHeight: "16px",
        whiteSpace: "nowrap",
        backgroundColor: dark ? tone.darkBg : tone.bg,
        color: dark ? tone.darkFg : tone.fg,
      }}
    >
      {children}
    </span>
  );
};

export const CustomTags = ({ tags }: { tags?: string }) => {
  const tagList = parseServerTags(tags);
  if (tagList.length === 0) {
    return <></>;
  }

  return (
    <>
      {tagList.map((tag, index) => (
        <TagBadge key={index} color={tag.color}>
          <label className="text-xs">{tag.text}</label>
        </TagBadge>
      ))}
    </>
  );
};

export default PriceTags;
