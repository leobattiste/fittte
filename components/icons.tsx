import type { ComponentType } from "react";
import {
  ArrowUpIcon, GiftIcon, PercentIcon, BellIcon, BookmarkSimpleIcon, CalendarBlankIcon, CameraIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, ChatCircleIcon, ChatsCircleIcon, CheckIcon, CopyIcon, CrosshairIcon, DotsThreeIcon,
  EnvelopeSimpleIcon, ExportIcon, EyeIcon, EyeSlashIcon, AppleLogoIcon, BroomIcon, EnvelopeOpenIcon, LinkSimpleIcon, QrCodeIcon, InfoIcon, LightbulbIcon, PauseCircleIcon, PlayCircleIcon, ReceiptIcon, BankIcon, ArrowClockwiseIcon, ArrowsLeftRightIcon, CalendarPlusIcon, ClockClockwiseIcon, CheckCircleIcon, BugIcon, StackIcon, UserMinusIcon, XCircleIcon, FileTextIcon, FlagIcon, GaugeIcon, GearSixIcon, HandPalmIcon, IdentificationCardIcon, LockSimpleIcon, MagnifyingGlassIcon, MapPinIcon, MapTrifoldIcon, MoonIcon, PlusIcon, ProhibitIcon,
  MagicWandIcon, DeviceMobileIcon, SelectionBackgroundIcon, WalletIcon, StorefrontIcon, QuestionIcon, ScissorsIcon, ShieldCheckIcon, SignOutIcon, SlidersHorizontalIcon, SmileyIcon, SquaresFourIcon, StarIcon, TranslateIcon, TrashIcon, GlobeSimpleIcon, PaletteIcon, CreditCardIcon, DownloadSimpleIcon, PhoneIcon, UserCircleIcon, UserIcon, UsersIcon, UsersThreeIcon, WarningIcon, XIcon,
} from "@phosphor-icons/react/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

/* Phosphor icons, the same set as the iPhone app. Size comes from Tailwind classes. `filled` means chosen, or you are here. */
export type Icon = ComponentType<{ className?: string; filled?: boolean; "aria-label"?: string }>;
const mk = (Drawing: PhosphorIcon, weight: "regular" | "bold" = "regular"): Icon =>
  function Icon({ className, filled, "aria-label": label }) {
    return <Drawing className={className} weight={filled ? "fill" : weight} aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined} />;
  };

export const Broom = mk(BroomIcon);
export const EnvelopeOpen = mk(EnvelopeOpenIcon);
export const LinkIcon = mk(LinkSimpleIcon);
export const Qr = mk(QrCodeIcon);
export const Info = mk(InfoIcon);
export const Bulb = mk(LightbulbIcon);
export const Pause = mk(PauseCircleIcon);
export const Play = mk(PlayCircleIcon);
export const ReceiptIcon_ = mk(ReceiptIcon);
export const Bank = mk(BankIcon);
export const Renew = mk(ArrowClockwiseIcon);
export const Swap = mk(ArrowsLeftRightIcon);
export const CalendarPlus = mk(CalendarPlusIcon);
export const Clock = mk(ClockClockwiseIcon);
export const CheckCircle = mk(CheckCircleIcon);
export const Bug = mk(BugIcon);
export const UserMinus = mk(UserMinusIcon);
export const XCircle = mk(XCircleIcon);
export const Stack = mk(StackIcon);
export const ArrowUp = mk(ArrowUpIcon);
export const Bell = mk(BellIcon);
export const MagicWand = mk(MagicWandIcon);
export const Phone_ = mk(DeviceMobileIcon);
export const CutOut = mk(SelectionBackgroundIcon);
export const Wallet = mk(WalletIcon);
export const Storefront = mk(StorefrontIcon);
export const Bookmark = mk(BookmarkSimpleIcon);
export const Calendar = mk(CalendarBlankIcon);
export const Camera = mk(CameraIcon);
export const CaretDown = mk(CaretDownIcon);
export const CaretLeft = mk(CaretLeftIcon);
export const CaretRight = mk(CaretRightIcon);
export const Chat = mk(ChatCircleIcon);
export const Chats = mk(ChatsCircleIcon);
export const Check = mk(CheckIcon, "bold");
export const Copy = mk(CopyIcon);
export const Crosshair = mk(CrosshairIcon);
export const MapIcon = mk(MapTrifoldIcon);
export const Dots = mk(DotsThreeIcon, "bold");
export const Envelope = mk(EnvelopeSimpleIcon);
export const Eye = mk(EyeIcon);
export const EyeSlash = mk(EyeSlashIcon);
export const AppleLogo = mk(AppleLogoIcon);
export const FileText = mk(FileTextIcon);
export const Flag = mk(FlagIcon);
export const Gauge = mk(GaugeIcon);
export const Gear = mk(GearSixIcon);
export const Grid = mk(SquaresFourIcon);
export const Hand = mk(HandPalmIcon);
export const IdCard = mk(IdentificationCardIcon);
export const Lock = mk(LockSimpleIcon);
export const MapPin = mk(MapPinIcon);
export const Plus = mk(PlusIcon);
export const Prohibit = mk(ProhibitIcon);
export const Question = mk(QuestionIcon);
export const Scissors = mk(ScissorsIcon);
export const Search = mk(MagnifyingGlassIcon);
export const Share = mk(ExportIcon);
export const Shield = mk(ShieldCheckIcon);
export const SignOut = mk(SignOutIcon);
export const Sliders = mk(SlidersHorizontalIcon);
export const Smiley = mk(SmileyIcon);
export const Star = mk(StarIcon);
export const Translate = mk(TranslateIcon);
export const Trash = mk(TrashIcon);
export const User = mk(UserIcon);
export const UserCircle = mk(UserCircleIcon);
export const Users = mk(UsersIcon);
export const UsersThree = mk(UsersThreeIcon);
export const Warning = mk(WarningIcon);
export const X = mk(XIcon);
export const Moon = mk(MoonIcon);
export const Globe = mk(GlobeSimpleIcon);
export const Palette = mk(PaletteIcon);
export const Card = mk(CreditCardIcon);
export const Download = mk(DownloadSimpleIcon);
export const Phone = mk(PhoneIcon);
export const Gift = mk(GiftIcon);
export const Percent = mk(PercentIcon);
