import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

// Auth page now redirects to Index which handles everything
const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invite = searchParams.get("invite");

  useEffect(() => {
    navigate(invite ? `/?invite=${invite}` : "/", { replace: true });
  }, [navigate, invite]);

  return null;
};

export default Auth;
