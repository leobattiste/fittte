import type { ComponentType, CSSProperties } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ImagesIcon,
  FavouriteIcon,
  Bookmark02Icon,
  Comment01Icon,
  SentIcon,
  SmileIcon,
  Copy01Icon,
  Delete02Icon,
  ViewOffSlashIcon,
  InformationCircleIcon,
  ArrowDown01Icon,
  Edit02Icon,
  ImageAdd01Icon,
  HandHelpingIcon,
  Add01Icon,
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp02Icon,
  Calendar03Icon,
  Call02Icon,
  Camera01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkBadge01Icon,
  User02Icon,
  Menu09Icon,
  Logout03Icon,
  XIcon,
  DiscoverCircleIcon,
  UserMultiple02Icon,
  UserAdd01Icon,
  GeometricShapes01Icon,
  DashboardSpeed01Icon,
  DashboardSquare01Icon,
  DumbbellIcon,
  File01Icon,
  Flag02Icon,
  HelpCircleIcon,
  LanguageSquareIcon,
  LicenseIcon,
  Location01Icon,
  LockIcon,
  Mail01Icon,
  Message01Icon,
  MoreHorizontalIcon,
  MoreVerticalIcon,
  Notification01Icon,
  Search01Icon,
  SecurityCheckIcon,
  Settings02Icon,
  Share01Icon,
  SlidersHorizontalIcon,
  ArrowUpDownIcon,
  StarIcon,
  Sun01Icon,
  Tick02Icon,
  UserCheck01Icon,
  UserIcon,
  UserMultipleIcon,
  Video01Icon,
  ViewIcon,
  ScissorIcon,
  BubbleChatIcon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";

/* Hugeicons wrapped with a simple className/strokeWidth API. Size comes from Tailwind classes. Stroke is fixed at 1.7 so every icon has the same weight (any strokeWidth prop is ignored). */
export type LucideIcon = ComponentType<{ className?: string; strokeWidth?: number; style?: CSSProperties; "aria-label"?: string }>;
type IconData = Parameters<typeof HugeiconsIcon>[0]["icon"];
const mk = (icon: IconData): LucideIcon =>
  function Icon({ className, style, "aria-label": label }) {
    return <HugeiconsIcon icon={icon} className={className} strokeWidth={1.7} style={style} aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined} />;
  };

export const ArrowUp = mk(ArrowUp02Icon);
export const ChevronLeft = mk(ArrowLeft01Icon);
export const ChevronRight = mk(ArrowRight01Icon);
export const MoreHorizontal = mk(MoreHorizontalIcon);
export const MoreVertical = mk(MoreVerticalIcon);
export const CalendarDays = mk(Calendar03Icon);
export const AlertTriangle = mk(Alert02Icon);
export const Video = mk(Video01Icon);
export const Phone = mk(Call02Icon);
export const Ban = mk(CancelCircleIcon);
export const Flag = mk(Flag02Icon);
export const UserRound = mk(UserIcon);
export const BadgeCheck = mk(CheckmarkBadge01Icon);
export const LayoutDashboard = mk(DashboardSquare01Icon);
export const Bell = mk(Notification01Icon);
export const Menu = mk(Menu09Icon);
export const LifeBuoy = mk(HelpCircleIcon);
export const FileText = mk(File01Icon);
export const ScrollText = mk(LicenseIcon);
export const Users = mk(UserMultipleIcon);
export const LogOut = mk(Logout03Icon);
export const Gauge = mk(DashboardSpeed01Icon);
export const MapPin = mk(Location01Icon);
export const Star = mk(StarIcon);
export const ShieldCheck = mk(SecurityCheckIcon);
export const Camera = mk(Camera01Icon);
export const Plus = mk(Add01Icon);
export const X = mk(Cancel01Icon);
export const Check = mk(Tick02Icon);
export const Search = mk(Search01Icon);
export const MessageCircle = mk(Message01Icon);
export const Share = mk(Share01Icon);
export const Lock = mk(LockIcon);
export const Languages = mk(LanguageSquareIcon);
export const Compass = mk(DiscoverCircleIcon);
export const UserCircle = mk(User02Icon);
export const CloseX = mk(XIcon);
export const Mail = mk(Mail01Icon);
export const Dumbbell = mk(DumbbellIcon);
export const Sun = mk(Sun01Icon);
export const SlidersHorizontal = mk(SlidersHorizontalIcon);
export const ArrowUpDown = mk(ArrowUpDownIcon);
export const UserCheck = mk(UserCheck01Icon);
export const Eye = mk(ViewIcon);
export const Settings2 = mk(Settings02Icon);

export const Scissors = mk(ScissorIcon);
export const Chats = mk(BubbleChatIcon);
export const UserBadge = mk(UserCircleIcon);

export const Edit = mk(Edit02Icon);
export const ImageAdd = mk(ImageAdd01Icon);
export const HandHelping = mk(HandHelpingIcon);
export const ChevronDown = mk(ArrowDown01Icon);
export const Info = mk(InformationCircleIcon);
export const EyeOff = mk(ViewOffSlashIcon);
export const Trash2 = mk(Delete02Icon);

export const Smile = mk(SmileIcon);
export const Copy = mk(Copy01Icon);

export const HeartLike = mk(FavouriteIcon);
export const Bookmark = mk(Bookmark02Icon);
export const Comment = mk(Comment01Icon);
export const Send = mk(SentIcon);
export const UserMultiple = mk(UserMultiple02Icon);
export const Images = mk(ImagesIcon);
export const UserAdd = mk(UserAdd01Icon);
export const Layers = mk(GeometricShapes01Icon);
