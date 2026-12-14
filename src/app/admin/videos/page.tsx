import AdminLayout from '@/components/admin/AdminLayout';
import VideoLibraryClient from './VideoLibraryClient';
import { getVideoLibraryAdminItems } from '@/actions/videoLibraryActions';

export default async function AdminVideosPage() {
  const videos = await getVideoLibraryAdminItems();
  return (
    <AdminLayout activeNavHref="/admin/videos">
      <VideoLibraryClient initialVideos={videos} />
    </AdminLayout>
  );
}
