import {Outlet} from 'react-router-dom';
import BardexRevealHost from './Bardex/BardexRevealHost';

export default function Layout() {
    return (
        <div className="w-full h-full bg-white relative overflow-hidden">
            <Outlet/>
            <BardexRevealHost/>
        </div>
    );
}
